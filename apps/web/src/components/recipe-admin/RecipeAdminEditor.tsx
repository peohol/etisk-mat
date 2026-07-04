"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { CSSProperties, DragEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { DisplayUnit, RecipeStep } from "@etisk-mat/domain";
import { groupStepsByPhase, isGatherStep, PHASE_TITLES } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import {
  saveRecipeAdminEdits,
  type EditedStepPayload,
  type RecipeAdminEditPayload,
} from "@/app/oppskrifter/[slug]/admin-actions";
import { lowerFirst } from "@/lib/text";
import type { AdminCorpusItem, RecipeAdminData } from "./types";
import { SubstitutionEditor } from "./SubstitutionEditor";
import {
  arrangementsEqual,
  buildStepArrangement,
  computeStepTarget,
  type StepFrameEntry,
} from "./stepDragReorder";

/*
 * Redigeringsflaten admin får DIREKTE på oppskriftssiden (ADR 0152): detaljer, ingredienser (med
 * byttealternativer), utstyr og steg – med dra-og-slipp mellom fasene, timere og utstyr per steg.
 * Endringene holdes lokalt til admin trykker «Lagre», og lagres da samlet via én server action.
 * Alt språk er dagligdags norsk – ingen tekniske begreper.
 */

const PHASES = PHASE_TITLES as readonly string[];

interface EditableStep {
  id: string;
  text: string;
  equipment: string[];
  hasTimer: boolean;
  timerMinutes: string;
  timerLabel: string;
  /** Har steget beholdere/avhengigheter/refs som bevares i bakgrunnen? Kun til info. */
  isNew: boolean;
}

interface LineState {
  position: number;
  ingredientId: string;
  name: string;
  unspecified: boolean;
  countedUnit?: string;
  section?: string;
  units: DisplayUnit[];
  originalQty: string;
  originalUnit?: DisplayUnit;
  originalNote: string;
  removed: boolean;
  qty: string;
  unit?: DisplayUnit;
  note: string;
}

interface AddedLine {
  key: number;
  item: AdminCorpusItem;
  qty: string;
  unit: DisplayUnit;
  note: string;
}

interface NewIngredientDraft {
  key: number;
  name: string;
  qty: string;
  unit: DisplayUnit | "";
  note: string;
}

/** Norsk desimal-tolerant talltolkning («1,5» → 1.5). NaN ved tomt/ugyldig. */
function parseQty(raw: string): number {
  return Number(raw.replace(",", ".").trim());
}

function toEditableStep(step: RecipeStep): EditableStep {
  return {
    id: step.id,
    text: step.text,
    equipment: [...step.equipment],
    hasTimer: step.timer !== undefined,
    timerMinutes: step.timer ? String(Math.round(step.timer.durationSeconds / 60) || 1) : "",
    timerLabel: step.timer?.label ?? "",
    isNew: false,
  };
}

/** Kort, stabil id for nye admin-steg (unik innen økten; serveren beholder den). */
function newStepId(): string {
  return `step-admin-${Math.random().toString(36).slice(2, 10)}`;
}

const cardStyle: CSSProperties = {
  border: "1px solid var(--em-line)",
  borderRadius: 12,
  background: "var(--em-surface)",
  padding: "10px 12px",
};

const inputStyle: CSSProperties = {
  padding: "6px 9px",
  fontSize: 14,
  borderRadius: 8,
  border: "1px solid var(--em-line-strong)",
  background: "var(--em-bg, #fff)",
  color: "inherit",
};

function SectionCard({
  title,
  children,
  lede,
}: {
  title: string;
  lede?: string;
  children: ReactNode;
}) {
  return (
    <section className="em-card em-card--pad emd-section">
      <div className="em-sechead">
        <h2 className="em-display" style={{ fontSize: 19 }}>
          {title}
        </h2>
      </div>
      {lede ? (
        <p className="em-faint" style={{ fontSize: 12.5, margin: "0 0 12px" }}>
          {lede}
        </p>
      ) : null}
      {children}
    </section>
  );
}

/** Enkel søke-velger over korpuset (gjenbrukt for «legg til ingrediens»). */
function CorpusSearch({
  corpus,
  placeholder,
  onPick,
}: {
  corpus: AdminCorpusItem[];
  placeholder: string;
  onPick: (item: AdminCorpusItem) => void;
}) {
  const [query, setQuery] = useState("");
  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return corpus.filter((item) => item.name.toLowerCase().includes(q)).slice(0, 8);
  }, [corpus, query]);
  return (
    <div style={{ position: "relative", maxWidth: 340 }}>
      <input
        type="text"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={placeholder}
        style={{ ...inputStyle, width: "100%" }}
        aria-label={placeholder}
      />
      {hits.length > 0 ? (
        <div
          style={{
            position: "absolute",
            zIndex: 20,
            top: "100%",
            left: 0,
            right: 0,
            marginTop: 4,
            border: "1px solid var(--em-line-strong)",
            borderRadius: 10,
            background: "var(--em-bg, #fff)",
            boxShadow: "0 8px 24px rgba(0,0,0,0.08)",
            overflow: "hidden",
          }}
          role="listbox"
        >
          {hits.map((item) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => {
                onPick(item);
                setQuery("");
              }}
              style={{
                display: "block",
                width: "100%",
                textAlign: "left",
                padding: "7px 10px",
                fontSize: 14,
                background: "none",
                border: "none",
                cursor: "pointer",
              }}
            >
              {lowerFirst(item.name)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default function RecipeAdminEditor({
  data,
  onClose,
}: {
  data: RecipeAdminData;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Kandidat-modus (ADR 0160): samme flate på vurderingssiden, men uten de publisert-avhengige
  // delene (byttealternativer + «helt ny ingrediens»-agentsporet – de håndteres av problemkortene).
  const isCandidate = data.target.kind === "candidate";

  // ── Detaljer ────────────────────────────────────────────────────────────────
  const [title, setTitle] = useState(data.title);
  const [description, setDescription] = useState(data.description);
  const [servings, setServings] = useState(String(data.servings));
  const [totalTime, setTotalTime] = useState(
    data.totalTimeMinutes === null ? "" : String(data.totalTimeMinutes),
  );

  // ── Ingredienser ────────────────────────────────────────────────────────────
  const [lines, setLines] = useState<LineState[]>(() =>
    data.lines.map((line) => ({
      position: line.position,
      ingredientId: line.ingredientId,
      name: line.name,
      unspecified: line.unspecified,
      countedUnit: line.countedUnit,
      section: line.section,
      units: line.units,
      originalQty: line.displayQuantity !== undefined ? String(line.displayQuantity) : "",
      originalUnit: line.displayUnit,
      originalNote: line.note ?? "",
      removed: false,
      qty: line.displayQuantity !== undefined ? String(line.displayQuantity) : "",
      unit: line.displayUnit,
      note: line.note ?? "",
    })),
  );
  const [additions, setAdditions] = useState<AddedLine[]>([]);
  const [newIngredients, setNewIngredients] = useState<NewIngredientDraft[]>([]);
  const [showNewIngredient, setShowNewIngredient] = useState(false);
  const keyRef = useRef(0);
  const nextKey = () => ++keyRef.current;

  // ── Utstyr ──────────────────────────────────────────────────────────────────
  const [equipment, setEquipment] = useState<string[]>([...data.equipment]);
  const [equipmentDirty, setEquipmentDirty] = useState(false);
  const [newEquipment, setNewEquipment] = useState("");

  // ── Steg (instruksjonsstegene gruppert per fase; «finn fram»-stegene bevares urørt) ──
  const [stepsByPhase, setStepsByPhase] = useState<Record<string, EditableStep[]>>(() => {
    const groups = groupStepsByPhase(data.steps.filter((step) => !isGatherStep(step)));
    return Object.fromEntries(
      groups.map((group) => [group.title, group.steps.map(toEditableStep)]),
    );
  });
  const [stepsDirty, setStepsDirty] = useState(false);

  // Dra-og-slipp: hva dras nå? (steg eller utstyr fra utstyrslisten)
  const [dragging, setDragging] = useState<
    { type: "step"; phase: string; index: number } | { type: "equipment"; index: number } | null
  >(null);
  const [dropTarget, setDropTarget] = useState<{ phase: string; index: number } | null>(null);

  // Pekerbasert dra-og-slipp for steg (ADR 0152, revidert): feltet som dras løftes ut og henger
  // med pekeren (boks-skygge), en placeholder viser hvor det lå, og nabofelter smetter automatisk
  // forbi når man har dratt over 1/3 av høyden deres. Egen mekanisme fra utstyrs-draget (som
  // fortsatt bruker nettleserens innebygde dra-og-slipp for å slippe utstyr på et steg).
  const [stepDrag, setStepDrag] = useState<{
    id: string;
    width: number;
    height: number;
    grabDX: number;
    grabDY: number;
    pointerX: number;
    pointerY: number;
  } | null>(null);
  // Kort/slippsoner måles ved drag-start; håndteringen leser dem via refs (utenom render-syklusen).
  const stepCardRefs = useRef(new Map<string, HTMLDivElement>());
  const phaseEndRefs = useRef(new Map<string, HTMLDivElement>());
  const stepDragCleanup = useRef<(() => void) | null>(null);

  // Rydd opp hvis komponenten forsvinner midt i et drag (lyttere på window).
  useEffect(() => () => stepDragCleanup.current?.(), []);

  const mutateSteps = (
    fn: (prev: Record<string, EditableStep[]>) => Record<string, EditableStep[]>,
  ) => {
    setStepsDirty(true);
    setStepsByPhase(fn);
  };

  /** Start et pekerbasert steg-drag fra håndtaket. Fanger layouten og lytter på window til slipp. */
  const startStepDrag = (phase: string, index: number, event: ReactPointerEvent) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    if (stepDragCleanup.current) return; // Alt et drag i gang (f.eks. andre finger) – ignorer.
    const step = stepsByPhase[phase]?.[index];
    if (!step) return;
    const card = stepCardRefs.current.get(step.id);
    if (!card) return;
    event.preventDefault();

    const rect = card.getBoundingClientRect();
    const grabDX = event.clientX - rect.left;
    const grabDY = event.clientY - rect.top;

    // Frys layouten (side-rom, inkl. scroll) så beslutningene ikke får tilbakekobling fra reflow.
    const scrollY = window.scrollY;
    const frame: StepFrameEntry[] = [];
    for (const p of PHASES) {
      (stepsByPhase[p] ?? []).forEach((s) => {
        const el = stepCardRefs.current.get(s.id);
        if (!el) return;
        const r = el.getBoundingClientRect();
        frame.push({
          id: s.id,
          phase: p,
          top: r.top + scrollY,
          bottom: r.bottom + scrollY,
          height: r.height,
        });
      });
    }
    const snapshot: Record<string, EditableStep[]> = Object.fromEntries(
      PHASES.map((p) => [p, [...(stepsByPhase[p] ?? [])]]),
    );

    setStepDrag({
      id: step.id,
      width: rect.width,
      height: rect.height,
      grabDX,
      grabDY,
      pointerX: event.clientX,
      pointerY: event.clientY,
    });

    let changed = false;

    const onMove = (moveEvent: PointerEvent) => {
      moveEvent.preventDefault();
      // Autoscroll når man drar mot topp/bunn av vinduet.
      const margin = 90;
      if (moveEvent.clientY < margin) {
        window.scrollBy(0, -Math.ceil((margin - moveEvent.clientY) / 5));
      } else if (moveEvent.clientY > window.innerHeight - margin) {
        window.scrollBy(0, Math.ceil((moveEvent.clientY - (window.innerHeight - margin)) / 5));
      }

      const pointerY = moveEvent.clientY + window.scrollY;

      // Tom fase har ingen kort å måle mot – slipp den inn dersom pekeren er over slippsonen.
      let target: { phase: string; index: number } | null = null;
      for (const p of PHASES) {
        if ((snapshot[p]?.length ?? 0) > 0) continue;
        const el = phaseEndRefs.current.get(p);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (moveEvent.clientY >= r.top && moveEvent.clientY <= r.bottom) {
          target = { phase: p, index: 0 };
          break;
        }
      }
      if (!target) target = computeStepTarget(frame, step.id, pointerY);

      const next = buildStepArrangement(snapshot, PHASES, step.id, target);
      // Reflekterer siste tilstand: drar man tilbake til utgangspunktet, regnes det ikke som endret.
      changed = !arrangementsEqual(next, snapshot, PHASES);
      setStepsByPhase(next);
      setStepDrag((prev) =>
        prev ? { ...prev, pointerX: moveEvent.clientX, pointerY: moveEvent.clientY } : prev,
      );
    };

    const finish = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      stepDragCleanup.current = null;
      if (changed) setStepsDirty(true);
      setStepDrag(null);
    };

    stepDragCleanup.current = finish;
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  };

  const updateStep = (phase: string, index: number, patch: Partial<EditableStep>) => {
    mutateSteps((prev) => ({
      ...prev,
      [phase]: prev[phase]!.map((step, i) => (i === index ? { ...step, ...patch } : step)),
    }));
  };

  const removeStep = (phase: string, index: number) => {
    mutateSteps((prev) => ({ ...prev, [phase]: prev[phase]!.filter((_, i) => i !== index) }));
  };

  const addStep = (phase: string) => {
    mutateSteps((prev) => ({
      ...prev,
      [phase]: [
        ...(prev[phase] ?? []),
        {
          id: newStepId(),
          text: "",
          equipment: [],
          hasTimer: false,
          timerMinutes: "",
          timerLabel: "",
          isNew: true,
        },
      ],
    }));
  };

  /** Flytt et steg til (phase, index) – brukt av både dra-og-slipp og pilknappene. */
  const moveStep = (
    from: { phase: string; index: number },
    to: { phase: string; index: number },
  ) => {
    mutateSteps((prev) => {
      const source = [...(prev[from.phase] ?? [])];
      const [step] = source.splice(from.index, 1);
      if (!step) return prev;
      const intermediate = { ...prev, [from.phase]: source };
      const target = [...(intermediate[to.phase] ?? [])];
      // Ved flytt innen samme fase peker `to.index` på plassen i den ALLEREDE reduserte listen.
      const insertAt = Math.max(0, Math.min(to.index, target.length));
      target.splice(insertAt, 0, step);
      return { ...intermediate, [to.phase]: target };
    });
  };

  /** Pilknapp-flytting: opp/ned i fasen, og videre til nabo-fasen fra ytterkanten. */
  const nudgeStep = (phase: string, index: number, direction: -1 | 1) => {
    const phaseIndex = PHASES.indexOf(phase);
    const list = stepsByPhase[phase] ?? [];
    const targetIndex = index + direction;
    if (targetIndex >= 0 && targetIndex < list.length) {
      moveStep({ phase, index }, { phase, index: targetIndex });
      return;
    }
    const neighbor = PHASES[phaseIndex + direction];
    if (!neighbor) return;
    const neighborLength = (stepsByPhase[neighbor] ?? []).length;
    moveStep({ phase, index }, { phase: neighbor, index: direction === -1 ? neighborLength : 0 });
  };

  const onStepDrop = (event: DragEvent, phase: string, index: number) => {
    event.preventDefault();
    setDropTarget(null);
    if (dragging?.type === "step") {
      let insertAt = index;
      if (dragging.phase === phase && dragging.index < index) insertAt = index - 1;
      moveStep({ phase: dragging.phase, index: dragging.index }, { phase, index: insertAt });
    } else if (dragging?.type === "equipment") {
      const name = equipment[dragging.index];
      const list = stepsByPhase[phase] ?? [];
      // Slippes PÅ et steg (ikke i enden av listen): legg utstyret til steget (uten duplikater).
      const step = list[index];
      if (name && step && !step.equipment.includes(name)) {
        updateStep(phase, index, { equipment: [...step.equipment, name] });
      }
    }
    setDragging(null);
  };

  // ── Lagring ─────────────────────────────────────────────────────────────────
  const ingredientsDirty =
    additions.length > 0 ||
    newIngredients.some((draft) => draft.name.trim().length > 0) ||
    lines.some(
      (line) =>
        line.removed ||
        line.qty !== line.originalQty ||
        line.unit !== line.originalUnit ||
        line.note !== line.originalNote,
    );
  const detailsDirty =
    title !== data.title ||
    description !== data.description ||
    servings !== String(data.servings) ||
    totalTime !== (data.totalTimeMinutes === null ? "" : String(data.totalTimeMinutes));
  const dirty = ingredientsDirty || detailsDirty || equipmentDirty || stepsDirty;

  const hasNewIngredients = newIngredients.some((draft) => draft.name.trim().length > 0);
  const remainingLineCount =
    lines.filter((line) => !line.removed).length + additions.length + newIngredients.length;

  // Steget som løftes ut og henger med pekeren (for den flytende «klonen» under render).
  const draggedStep = stepDrag
    ? PHASES.flatMap((phase) => stepsByPhase[phase] ?? []).find((step) => step.id === stepDrag.id)
    : undefined;

  const save = () => {
    setError(null);
    if (title.trim().length === 0) {
      setError("Oppskriften må ha en tittel.");
      return;
    }
    const servingsNumber = Number(servings);
    if (!Number.isInteger(servingsNumber) || servingsNumber < 1) {
      setError("Antall porsjoner må være et helt tall (minst 1).");
      return;
    }
    if (remainingLineCount === 0) {
      setError("Oppskriften må ha minst én ingrediens.");
      return;
    }
    for (const line of lines) {
      if (line.removed || line.unspecified) continue;
      const qty = parseQty(line.qty);
      if (!Number.isFinite(qty) || qty <= 0) {
        setError(`Mengden for «${lowerFirst(line.name)}» må være et tall større enn 0.`);
        return;
      }
    }
    for (const add of additions) {
      const qty = parseQty(add.qty);
      if (!Number.isFinite(qty) || qty <= 0) {
        setError(`Mengden for «${lowerFirst(add.item.name)}» må være et tall større enn 0.`);
        return;
      }
    }
    const stepsPayload: EditedStepPayload[] | undefined = stepsDirty
      ? PHASES.flatMap((phase) =>
          (stepsByPhase[phase] ?? []).map((step) => {
            const minutes = parseQty(step.timerMinutes);
            return {
              id: step.id,
              phase,
              text: step.text,
              equipment: step.equipment,
              timer:
                step.hasTimer && Number.isFinite(minutes) && minutes > 0
                  ? {
                      durationSeconds: Math.round(minutes * 60),
                      label: step.timerLabel.trim() || step.text.trim().slice(0, 40),
                    }
                  : null,
            };
          }),
        )
      : undefined;
    if (stepsPayload) {
      if (stepsPayload.length === 0) {
        setError("Oppskriften må ha minst ett steg.");
        return;
      }
      if (stepsPayload.some((step) => step.text.trim().length === 0)) {
        setError("Alle steg må ha tekst (slett heller steget hvis det ikke trengs).");
        return;
      }
    }

    const payload: RecipeAdminEditPayload = {
      recipeId: data.recipeId,
      slug: data.slug,
      ...(data.target.kind === "candidate" ? { candidateId: data.target.candidateId } : {}),
      lines: lines.map((line) => ({
        position: line.position,
        ...(line.removed ? { removed: true } : {}),
        ...(!line.removed && !line.unspecified
          ? { displayQuantity: parseQty(line.qty), displayUnit: line.unit }
          : {}),
        ...(!line.removed && line.note !== line.originalNote ? { note: line.note } : {}),
      })),
      additions: additions.map((add) => ({
        ingredientId: add.item.id,
        displayQuantity: parseQty(add.qty),
        displayUnit: add.unit,
        ...(add.note.trim() ? { note: add.note.trim() } : {}),
      })),
      newIngredients: newIngredients
        .filter((draft) => draft.name.trim().length > 0)
        .map((draft) => {
          const qty = parseQty(draft.qty);
          return {
            name: draft.name.trim(),
            ...(Number.isFinite(qty) && qty > 0 && draft.unit
              ? { displayQuantity: qty, displayUnit: draft.unit }
              : {}),
            ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
          };
        }),
      ...(stepsPayload ? { steps: stepsPayload } : {}),
      ...(equipmentDirty ? { equipment } : {}),
      ...(detailsDirty
        ? {
            details: {
              ...(title !== data.title ? { title } : {}),
              ...(description !== data.description ? { description } : {}),
              ...(servings !== String(data.servings) ? { servings: servingsNumber } : {}),
              ...(totalTime !==
              (data.totalTimeMinutes === null ? "" : String(data.totalTimeMinutes))
                ? { totalTimeMinutes: totalTime.trim() === "" ? null : Number(totalTime) }
                : {}),
            },
          }
        : {}),
    };

    startTransition(async () => {
      const result = await saveRecipeAdminEdits(payload);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (result.outcome === "queued") {
        window.alert(
          result.hidden
            ? "Endringene er sendt til systemet, som henter inn data for den nye ingrediensen. Oppskriften er midlertidig skjult for besøkende – du kan vise den igjen fra oppskriftssiden når du mener den er klar."
            : "Endringene er sendt til systemet, som henter inn data for den nye ingrediensen.",
        );
      } else if (result.warning) {
        window.alert(`Endringene er lagret. Men merk: ${result.warning}`);
      }
      onClose();
      router.refresh();
    });
  };

  // ── Render-hjelpere ─────────────────────────────────────────────────────────

  const unitLabel = (line: LineState, unit: DisplayUnit) =>
    unit === "stk" && line.countedUnit ? line.countedUnit : unit;

  const equipmentChip = (name: string, index: number) => (
    <span
      key={`${name}-${index}`}
      draggable
      onDragStart={(event) => {
        setDragging({ type: "equipment", index });
        event.dataTransfer.setData("text/plain", name);
        event.dataTransfer.effectAllowed = "copyMove";
      }}
      onDragEnd={() => setDragging(null)}
      onDragOver={(event) => {
        if (dragging?.type === "equipment" && dragging.index !== index) event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        if (dragging?.type !== "equipment" || dragging.index === index) return;
        setEquipment((prev) => {
          const next = [...prev];
          const [moved] = next.splice(dragging.index, 1);
          if (moved !== undefined) next.splice(index, 0, moved);
          return next;
        });
        setEquipmentDirty(true);
        setDragging(null);
      }}
      className="em-chip"
      style={{
        cursor: "grab",
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        userSelect: "none",
      }}
      title="Dra for å endre rekkefølgen, eller slipp på et steg for å knytte utstyret til steget"
    >
      <Icon name="flask" size={12} />
      {name}
      <button
        type="button"
        onClick={() => {
          setEquipment((prev) => prev.filter((_, i) => i !== index));
          setEquipmentDirty(true);
        }}
        aria-label={`Fjern ${name}`}
        style={{
          background: "none",
          border: "none",
          cursor: "pointer",
          padding: 0,
          display: "inline-flex",
          color: "inherit",
        }}
      >
        <Icon name="close" size={11} />
      </button>
    </span>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18, paddingBottom: 90 }}>
      <SectionCard
        title="Om oppskriften"
        lede="Tittel, beskrivelse, porsjoner og tid. Mengdene i ingredienslisten gjelder hele oppskriften."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 640 }}>
          <label style={{ fontSize: 13, fontWeight: 600 }}>
            Tittel
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              style={{ ...inputStyle, width: "100%", marginTop: 4 }}
            />
          </label>
          <label style={{ fontSize: 13, fontWeight: 600 }}>
            Kort beskrivelse
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={2}
              style={{ ...inputStyle, width: "100%", marginTop: 4, resize: "vertical" }}
            />
          </label>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
            <label style={{ fontSize: 13, fontWeight: 600 }}>
              Porsjoner
              <input
                type="number"
                min={1}
                step={1}
                value={servings}
                onChange={(event) => setServings(event.target.value)}
                style={{ ...inputStyle, width: 90, marginTop: 4, display: "block" }}
              />
            </label>
            <label style={{ fontSize: 13, fontWeight: 600 }}>
              Total tid (minutter)
              <input
                type="number"
                min={1}
                step={1}
                value={totalTime}
                onChange={(event) => setTotalTime(event.target.value)}
                placeholder="ikke oppgitt"
                style={{ ...inputStyle, width: 120, marginTop: 4, display: "block" }}
              />
            </label>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Ingredienser"
        lede="Endre mengder, fjern linjer eller legg til ingredienser. Skår, næring og pris beregnes automatisk på nytt – de kan ikke overstyres."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {lines.map((line, index) => (
            <div
              key={line.position}
              style={{
                ...cardStyle,
                opacity: line.removed ? 0.45 : 1,
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              {line.section && (index === 0 || lines[index - 1]?.section !== line.section) ? (
                <div className="em-eyebrow">{line.section}</div>
              ) : null}
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontWeight: 600, fontSize: 14.5, flex: "1 1 160px" }}>
                  {lowerFirst(line.name)}
                  {line.removed ? (
                    <span className="em-faint" style={{ fontSize: 12 }}>
                      {" "}
                      · fjernes ved lagring
                    </span>
                  ) : null}
                </span>
                {!line.unspecified && !line.removed ? (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={line.qty}
                      onChange={(event) =>
                        setLines((prev) =>
                          prev.map((l, i) => (i === index ? { ...l, qty: event.target.value } : l)),
                        )
                      }
                      aria-label={`Mengde for ${line.name}`}
                      style={{ ...inputStyle, width: 74, textAlign: "right" }}
                    />
                    <select
                      value={line.unit}
                      onChange={(event) =>
                        setLines((prev) =>
                          prev.map((l, i) =>
                            i === index ? { ...l, unit: event.target.value as DisplayUnit } : l,
                          ),
                        )
                      }
                      aria-label={`Enhet for ${line.name}`}
                      style={{ ...inputStyle, width: "auto" }}
                      disabled={line.units.length <= 1}
                    >
                      {(line.units.length > 0 ? line.units : line.unit ? [line.unit] : []).map(
                        (unit) => (
                          <option key={unit} value={unit}>
                            {unitLabel(line, unit)}
                          </option>
                        ),
                      )}
                    </select>
                  </span>
                ) : null}
                {line.unspecified && !line.removed ? (
                  <span className="em-faint" style={{ fontSize: 12 }}>
                    mengde etter behov
                  </span>
                ) : null}
                <button
                  type="button"
                  className="em-btn em-btn--ghost em-btn--sm"
                  onClick={() =>
                    setLines((prev) =>
                      prev.map((l, i) => (i === index ? { ...l, removed: !l.removed } : l)),
                    )
                  }
                >
                  {line.removed ? "Angre" : "Fjern"}
                </button>
              </div>
              {!line.removed ? (
                <input
                  type="text"
                  value={line.note}
                  onChange={(event) =>
                    setLines((prev) =>
                      prev.map((l, i) => (i === index ? { ...l, note: event.target.value } : l)),
                    )
                  }
                  placeholder="Notat (f.eks. «finhakket») – valgfritt"
                  aria-label={`Notat for ${line.name}`}
                  style={{ ...inputStyle, fontSize: 12.5, width: "100%", maxWidth: 420 }}
                />
              ) : null}
              {!line.removed && !isCandidate ? (
                <SubstitutionEditor
                  recipeId={data.recipeId}
                  slug={data.slug}
                  position={line.position}
                  lineName={line.name}
                  corpus={data.corpus}
                  substitutions={data.substitutions.filter((sub) => sub.position === line.position)}
                />
              ) : null}
            </div>
          ))}

          {additions.map((add, index) => (
            <div
              key={add.key}
              style={{
                ...cardStyle,
                borderStyle: "dashed",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontWeight: 600, fontSize: 14.5, flex: "1 1 160px" }}>
                  {lowerFirst(add.item.name)}
                  <span className="em-faint" style={{ fontSize: 12 }}>
                    {" "}
                    · ny linje
                  </span>
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={add.qty}
                  onChange={(event) =>
                    setAdditions((prev) =>
                      prev.map((a, i) => (i === index ? { ...a, qty: event.target.value } : a)),
                    )
                  }
                  aria-label={`Mengde for ${add.item.name}`}
                  style={{ ...inputStyle, width: 74, textAlign: "right" }}
                />
                <select
                  value={add.unit}
                  onChange={(event) =>
                    setAdditions((prev) =>
                      prev.map((a, i) =>
                        i === index ? { ...a, unit: event.target.value as DisplayUnit } : a,
                      ),
                    )
                  }
                  aria-label={`Enhet for ${add.item.name}`}
                  style={{ ...inputStyle, width: "auto" }}
                >
                  {add.item.units.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="em-btn em-btn--ghost em-btn--sm"
                  onClick={() => setAdditions((prev) => prev.filter((_, i) => i !== index))}
                >
                  Fjern
                </button>
              </div>
              <input
                type="text"
                value={add.note}
                onChange={(event) =>
                  setAdditions((prev) =>
                    prev.map((a, i) => (i === index ? { ...a, note: event.target.value } : a)),
                  )
                }
                placeholder="Notat (valgfritt)"
                style={{ ...inputStyle, fontSize: 12.5, width: "100%", maxWidth: 420 }}
              />
            </div>
          ))}

          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
            <div className="em-eyebrow">Legg til ingrediens</div>
            <CorpusSearch
              corpus={data.corpus}
              placeholder="Søk i ingrediensregisteret …"
              onPick={(item) =>
                setAdditions((prev) => [
                  ...prev,
                  { key: nextKey(), item, qty: "", unit: item.units[0] ?? "g", note: "" },
                ])
              }
            />
            {isCandidate ? null : !showNewIngredient ? (
              <button
                type="button"
                className="em-btn em-btn--ghost em-btn--sm"
                style={{ alignSelf: "flex-start" }}
                onClick={() => {
                  setShowNewIngredient(true);
                  setNewIngredients((prev) =>
                    prev.length > 0
                      ? prev
                      : [{ key: nextKey(), name: "", qty: "", unit: "", note: "" }],
                  );
                }}
              >
                Fant du ikke ingrediensen? Legg til en helt ny
              </button>
            ) : (
              <div
                style={{
                  ...cardStyle,
                  background: "var(--em-data-bg, #eef2ff)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <p style={{ fontSize: 12.5, margin: 0 }}>
                  En helt ny ingrediens må systemet først hente inn næringsdata og annen informasjon
                  om. Når du lagrer, settes innhentingen i gang automatisk, og oppskriften{" "}
                  <strong>skjules midlertidig</strong> for besøkende til dataene er på plass og du
                  viser den igjen.
                </p>
                {newIngredients.map((draft, index) => (
                  <div key={draft.key} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <input
                      type="text"
                      value={draft.name}
                      onChange={(event) =>
                        setNewIngredients((prev) =>
                          prev.map((d, i) =>
                            i === index ? { ...d, name: event.target.value } : d,
                          ),
                        )
                      }
                      placeholder="Navn på den nye ingrediensen"
                      style={{ ...inputStyle, flex: "1 1 200px" }}
                    />
                    <input
                      type="text"
                      inputMode="decimal"
                      value={draft.qty}
                      onChange={(event) =>
                        setNewIngredients((prev) =>
                          prev.map((d, i) => (i === index ? { ...d, qty: event.target.value } : d)),
                        )
                      }
                      placeholder="Mengde"
                      style={{ ...inputStyle, width: 80, textAlign: "right" }}
                    />
                    <select
                      value={draft.unit}
                      onChange={(event) =>
                        setNewIngredients((prev) =>
                          prev.map((d, i) =>
                            i === index
                              ? { ...d, unit: event.target.value as DisplayUnit | "" }
                              : d,
                          ),
                        )
                      }
                      style={{ ...inputStyle, width: "auto" }}
                    >
                      <option value="">enhet</option>
                      {(["g", "ml", "ts", "ss", "stk"] as const).map((unit) => (
                        <option key={unit} value={unit}>
                          {unit}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="em-btn em-btn--ghost em-btn--sm"
                      onClick={() => {
                        setNewIngredients((prev) => prev.filter((_, i) => i !== index));
                        if (newIngredients.length <= 1) setShowNewIngredient(false);
                      }}
                    >
                      Fjern
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Utstyr"
        lede="Legg til, fjern eller endre rekkefølgen (dra). Dra et utstyr bort på et steg for å vise det der – det blir liggende i listen og kan brukes i flere steg."
      >
        <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginBottom: 10 }}>
          {equipment.length > 0 ? (
            equipment.map((name, index) => equipmentChip(name, index))
          ) : (
            <span className="em-faint" style={{ fontSize: 13 }}>
              Ingen utstyr i listen.
            </span>
          )}
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const name = newEquipment.trim();
            if (!name || equipment.includes(name)) return;
            setEquipment((prev) => [...prev, name]);
            setEquipmentDirty(true);
            setNewEquipment("");
          }}
          style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
        >
          <input
            type="text"
            value={newEquipment}
            onChange={(event) => setNewEquipment(event.target.value)}
            placeholder="Nytt utstyr (f.eks. «stekepanne»)"
            style={{ ...inputStyle, width: 240 }}
          />
          <button type="submit" className="em-btn em-btn--ghost em-btn--sm">
            <Icon name="plus" size={13} /> Legg til
          </button>
        </form>
      </SectionCard>

      {PHASES.map((phase) => {
        const steps = stepsByPhase[phase] ?? [];
        return (
          <SectionCard
            key={phase}
            title={phase}
            lede={
              phase === PHASES[0]
                ? "Endre teksten, slett eller legg til steg. Dra i håndtaket for å flytte et steg – også mellom Forberedelser, Tilbereding og Servering."
                : undefined
            }
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {steps.map((step, index) => {
                const dragged = stepDrag?.id === step.id;
                return (
                  <div
                    key={step.id}
                    ref={(el) => {
                      if (el) stepCardRefs.current.set(step.id, el);
                      else stepCardRefs.current.delete(step.id);
                    }}
                    onDragOver={(event) => {
                      if (dragging?.type !== "equipment") return;
                      event.preventDefault();
                      setDropTarget({ phase, index });
                    }}
                    onDragLeave={() =>
                      setDropTarget((current) =>
                        current?.phase === phase && current.index === index ? null : current,
                      )
                    }
                    onDrop={(event) => onStepDrop(event, phase, index)}
                    style={
                      dragged
                        ? {
                            // Placeholderen: der feltet lå, og der det lander om man slipper her.
                            height: stepDrag!.height,
                            borderRadius: 12,
                            border: "2px dashed var(--em-accent, #c26b4d)",
                            background: "var(--em-data-bg, rgba(194,107,77,0.07))",
                          }
                        : {
                            ...cardStyle,
                            display: "flex",
                            gap: 10,
                            outline:
                              dropTarget?.phase === phase &&
                              dropTarget.index === index &&
                              dragging?.type === "equipment"
                                ? "2px dashed var(--em-accent, #c26b4d)"
                                : "none",
                          }
                    }
                  >
                    {dragged ? null : (
                      <>
                        <span
                          onPointerDown={(event) => startStepDrag(phase, index, event)}
                          title="Dra for å flytte steget"
                          aria-label="Dra for å flytte steget"
                          style={{
                            cursor: "grab",
                            alignSelf: "flex-start",
                            padding: "4px 2px",
                            color: "var(--em-ink-3)",
                            fontSize: 15,
                            lineHeight: 1,
                            userSelect: "none",
                            touchAction: "none",
                          }}
                        >
                          ⠿
                        </span>
                        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                          <textarea
                            value={step.text}
                            onChange={(event) =>
                              updateStep(phase, index, { text: event.target.value })
                            }
                            rows={2}
                            placeholder="Hva skal gjøres i dette steget?"
                            aria-label={`Steg ${index + 1} i ${phase}`}
                            style={{ ...inputStyle, width: "100%", resize: "vertical" }}
                          />
                          <div
                            style={{
                              display: "flex",
                              gap: 6,
                              flexWrap: "wrap",
                              alignItems: "center",
                            }}
                          >
                            {step.equipment.map((name, equipmentIndex) => (
                              <span
                                key={`${name}-${equipmentIndex}`}
                                className="em-chip"
                                style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
                              >
                                <Icon name="flask" size={11} />
                                {name}
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateStep(phase, index, {
                                      equipment: step.equipment.filter(
                                        (_, i) => i !== equipmentIndex,
                                      ),
                                    })
                                  }
                                  aria-label={`Fjern ${name} fra steget`}
                                  style={{
                                    background: "none",
                                    border: "none",
                                    cursor: "pointer",
                                    padding: 0,
                                    display: "inline-flex",
                                    color: "inherit",
                                  }}
                                >
                                  <Icon name="close" size={10} />
                                </button>
                              </span>
                            ))}
                            {equipment.filter((name) => !step.equipment.includes(name)).length >
                            0 ? (
                              <select
                                value=""
                                onChange={(event) => {
                                  const name = event.target.value;
                                  if (name) {
                                    updateStep(phase, index, {
                                      equipment: [...step.equipment, name],
                                    });
                                  }
                                }}
                                aria-label="Knytt utstyr til steget"
                                style={{
                                  ...inputStyle,
                                  fontSize: 12,
                                  padding: "3px 6px",
                                  width: "auto",
                                }}
                              >
                                <option value="">+ utstyr</option>
                                {equipment
                                  .filter((name) => !step.equipment.includes(name))
                                  .map((name) => (
                                    <option key={name} value={name}>
                                      {name}
                                    </option>
                                  ))}
                              </select>
                            ) : null}
                          </div>
                          <div
                            style={{
                              display: "flex",
                              gap: 8,
                              flexWrap: "wrap",
                              alignItems: "center",
                            }}
                          >
                            {step.hasTimer ? (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 6,
                                  flexWrap: "wrap",
                                }}
                              >
                                <Icon name="clock" size={13} />
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={step.timerMinutes}
                                  onChange={(event) =>
                                    updateStep(phase, index, { timerMinutes: event.target.value })
                                  }
                                  aria-label="Timer i minutter"
                                  style={{
                                    ...inputStyle,
                                    width: 60,
                                    textAlign: "right",
                                    fontSize: 12.5,
                                  }}
                                />
                                <span style={{ fontSize: 12.5 }}>min</span>
                                <input
                                  type="text"
                                  value={step.timerLabel}
                                  onChange={(event) =>
                                    updateStep(phase, index, { timerLabel: event.target.value })
                                  }
                                  placeholder="Hva gjelder timeren? (f.eks. «Løk – steking»)"
                                  aria-label="Timer-etikett"
                                  style={{ ...inputStyle, fontSize: 12.5, width: 220 }}
                                />
                                <button
                                  type="button"
                                  className="em-btn em-btn--ghost em-btn--sm"
                                  onClick={() =>
                                    updateStep(phase, index, {
                                      hasTimer: false,
                                      timerMinutes: "",
                                      timerLabel: "",
                                    })
                                  }
                                >
                                  Fjern timer
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="em-btn em-btn--ghost em-btn--sm"
                                onClick={() => updateStep(phase, index, { hasTimer: true })}
                              >
                                <Icon name="clock" size={12} /> Legg til timer
                              </button>
                            )}
                          </div>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                          <button
                            type="button"
                            onClick={() => nudgeStep(phase, index, -1)}
                            disabled={phase === PHASES[0] && index === 0}
                            aria-label="Flytt steget opp"
                            className="em-btn em-btn--ghost em-btn--sm"
                            style={{ padding: "2px 7px" }}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            onClick={() => nudgeStep(phase, index, 1)}
                            disabled={
                              phase === PHASES[PHASES.length - 1] && index === steps.length - 1
                            }
                            aria-label="Flytt steget ned"
                            className="em-btn em-btn--ghost em-btn--sm"
                            style={{ padding: "2px 7px" }}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            onClick={() => removeStep(phase, index)}
                            aria-label="Slett steget"
                            className="em-btn em-btn--ghost em-btn--sm"
                            style={{ padding: "2px 7px", color: "#9a3b2e" }}
                          >
                            <Icon name="close" size={12} />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
              {/* Slippsone i enden av fasen – gjør det mulig å slippe et steg i en tom fase. */}
              <div
                ref={(el) => {
                  if (el) phaseEndRefs.current.set(phase, el);
                  else phaseEndRefs.current.delete(phase);
                }}
                style={{
                  minHeight: stepDrag && steps.length === 0 ? 44 : 0,
                  borderRadius: 10,
                  border: stepDrag && steps.length === 0 ? "2px dashed var(--em-line)" : "none",
                  display: stepDrag && steps.length === 0 ? "flex" : "block",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 12.5,
                  color: "var(--em-ink-3)",
                  transition: "min-height 120ms",
                }}
                aria-hidden="true"
              >
                {stepDrag && steps.length === 0 ? "Slipp her" : null}
              </div>
              <button
                type="button"
                className="em-btn em-btn--ghost em-btn--sm"
                style={{ alignSelf: "flex-start" }}
                onClick={() => addStep(phase)}
              >
                <Icon name="plus" size={13} /> Legg til steg i {lowerFirst(phase)}
              </button>
            </div>
          </SectionCard>
        );
      })}

      {/* Lagringslinje: fast nederst mens man redigerer. */}
      <div
        style={{
          position: "fixed",
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 45,
          background: "var(--em-surface)",
          borderTop: "1px solid var(--em-line-strong)",
          padding: "10px 16px calc(env(safe-area-inset-bottom) + 10px)",
          display: "flex",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 600, display: "inline-flex", gap: 6 }}>
          <Icon name="gear" size={15} />
          Du redigerer oppskriften
        </span>
        {error ? (
          <span role="alert" style={{ color: "#9a3b2e", fontSize: 13 }}>
            {error}
          </span>
        ) : hasNewIngredients ? (
          <span className="em-faint" style={{ fontSize: 12.5 }}>
            Inneholder en ny ingrediens: sendes til systemet, og oppskriften skjules midlertidig.
          </span>
        ) : (
          <span className="em-faint" style={{ fontSize: 12.5 }}>
            {dirty ? "Ulagrede endringer." : "Ingen endringer ennå."}
          </span>
        )}
        <span style={{ marginLeft: "auto", display: "inline-flex", gap: 8 }}>
          <button
            type="button"
            className="em-btn em-btn--ghost"
            disabled={pending}
            onClick={() => {
              if (!dirty || window.confirm("Forkaste endringene du har gjort?")) onClose();
            }}
          >
            Avbryt
          </button>
          <button
            type="button"
            className="em-btn em-btn--primary"
            disabled={pending || !dirty}
            onClick={save}
          >
            {pending
              ? "Lagrer …"
              : hasNewIngredients
                ? "Lagre og send til systemet"
                : "Lagre endringene"}
          </button>
        </span>
      </div>

      {/* Det løftede feltet som henger med pekeren mens man drar (boks-skygge signaliserer løftet). */}
      {stepDrag && draggedStep ? (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            left: stepDrag.pointerX - stepDrag.grabDX,
            top: stepDrag.pointerY - stepDrag.grabDY,
            width: stepDrag.width,
            height: stepDrag.height,
            zIndex: 60,
            pointerEvents: "none",
            overflow: "hidden",
            ...cardStyle,
            display: "flex",
            gap: 10,
            boxShadow: "0 18px 42px rgba(0, 0, 0, 0.28)",
            transform: "scale(1.015)",
            opacity: 0.97,
            cursor: "grabbing",
          }}
        >
          <span
            style={{
              alignSelf: "flex-start",
              padding: "4px 2px",
              color: "var(--em-ink-3)",
              fontSize: 15,
              lineHeight: 1,
            }}
          >
            ⠿
          </span>
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              gap: 6,
              overflow: "hidden",
            }}
          >
            <div style={{ fontSize: 14, whiteSpace: "pre-wrap", overflow: "hidden" }}>
              {draggedStep.text.trim() || "Nytt steg"}
            </div>
            {draggedStep.equipment.length > 0 ? (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {draggedStep.equipment.map((name, i) => (
                  <span
                    key={`${name}-${i}`}
                    className="em-chip"
                    style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
                  >
                    <Icon name="flask" size={11} />
                    {name}
                  </span>
                ))}
              </div>
            ) : null}
            {draggedStep.hasTimer ? (
              <div style={{ fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Icon name="clock" size={13} />
                {draggedStep.timerMinutes || "?"} min
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
