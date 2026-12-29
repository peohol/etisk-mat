"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import type { CSSProperties, DragEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { DisplayUnit, RecipeStep } from "@etisk-mat/domain";
import {
  equipmentCategoryOf,
  groupStepsByPhase,
  isGatherStep,
  PHASE_TITLES,
} from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import {
  saveRecipeAdminEdits,
  type EditedStepPayload,
  type RecipeAdminEditPayload,
} from "@/app/oppskrifter/[slug]/admin-actions";
import { useUnsavedChangesWarning } from "@/lib/form-draft/use-unsaved-changes-warning";
import { servingsLabel } from "@/lib/format-servings";
import { lowerFirst } from "@/lib/text";
import { AnchoredDropdown } from "@/components/AnchoredDropdown";
import { useDragReorder } from "@/components/dnd/useDragReorder";
import { useActionLoading } from "@/components/NavigationLoader";
import type { AdminCorpusItem, RecipeAdminData } from "./types";
import { SubstitutionEditor } from "./SubstitutionEditor";

/*
 * Redigeringsflaten admin får DIREKTE på oppskriftssiden (ADR 0152): detaljer, ingredienser (med
 * byttealternativer), utstyr og steg – med dra-og-slipp mellom fasene, timere og utstyr per steg.
 * Endringene holdes lokalt til admin trykker «Lagre», og lagres da samlet via én server action.
 * Alt språk er dagligdags norsk – ingen tekniske begreper.
 */

const PHASES = PHASE_TITLES as readonly string[];

// Ingredienslista er én enkelt dra-og-slipp-bane (til forskjell fra stegene som har én per fase).
const INGREDIENT_LANE = "ingredients";
const INGREDIENT_LANES = [INGREDIENT_LANE] as const;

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
  borderRadius: "var(--em-r)",
  background: "var(--em-surface)",
  padding: "10px 12px",
};

const inputStyle: CSSProperties = {
  padding: "6px 9px",
  fontSize: 14,
  borderRadius: "var(--em-r)",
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
  const inputRef = useRef<HTMLInputElement>(null);
  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return corpus.filter((item) => item.name.toLowerCase().includes(q)).slice(0, 8);
  }, [corpus, query]);
  return (
    <div style={{ position: "relative", maxWidth: 340 }}>
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={placeholder}
        style={{ ...inputStyle, width: "100%" }}
        aria-label={placeholder}
      />
      {/* Portal-forankret liste (ADR-fri UI-fiks): unngår at treffene klippes av `.em-card`. */}
      <AnchoredDropdown anchorRef={inputRef} open={hits.length > 0}>
        {hits.map((item) => (
          <button
            key={item.id}
            type="button"
            role="option"
            aria-selected={false}
            onMouseDown={(event) => event.preventDefault()}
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
      </AnchoredDropdown>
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
  // Vis den delte lasteindikatoren mens endringene lagres (server-rundtur + refresh).
  useActionLoading(pending);
  // Kandidat-modus (ADR 0160): samme flate på vurderingssiden, men uten de publisert-avhengige
  // delene (byttealternativer + «helt ny ingrediens»-agentsporet – de håndteres av problemkortene).
  const isCandidate = data.target.kind === "candidate";
  // Utgangspunktet redigeringene bygger på, låst ved åpning som resten av tilstanden (issue #601).
  // Revaliderer siden mens editoren er åpen, får `data` nye verdier; da skal lagringen avvises, ikke
  // sende de gamle redigeringene med det nye fingeravtrykket.
  const [baseFingerprint] = useState(data.baseFingerprint);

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
  // Utgangsrekkefølgen på ingredienslinjene, for å oppdage om admin har dratt om på dem.
  const originalLineOrder = useRef(data.lines.map((line) => line.position).join(","));
  const linesReordered = lines.map((line) => line.position).join(",") !== originalLineOrder.current;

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

  const mutateSteps = (
    fn: (prev: Record<string, EditableStep[]>) => Record<string, EditableStep[]>,
  ) => {
    setStepsDirty(true);
    setStepsByPhase(fn);
  };

  // Pekerbasert dra-og-slipp for steg (ADR 0152), nå på den generaliserte `useDragReorder`: feltet
  // som dras løftes ut og henger med pekeren (boks-skygge), en placeholder viser hvor det lå, og
  // nabofelter smetter automatisk på plass (FLIP-animasjon) ved den kant-baserte 1/3-terskelen –
  // også mellom fasene og inn i tomme faser. Utstyrs-draget beholder nettleserens innebygde DnD.
  const stepsDnd = useDragReorder<EditableStep>({
    lanes: PHASES,
    items: stepsByPhase,
    getId: (step) => step.id,
    onReorder: (next) => setStepsByPhase(next),
    onDrop: (changed) => {
      if (changed) setStepsDirty(true);
    },
  });

  // Samme dra-og-slipp for ingredienslinjene (én bane). «Endret»-flagget utledes av rekkefølgen
  // (`linesReordered`), så vi trenger ikke onDrop her.
  const ingredientsDnd = useDragReorder<LineState>({
    lanes: INGREDIENT_LANES,
    items: { [INGREDIENT_LANE]: lines },
    getId: (line) => String(line.position),
    onReorder: (next) => setLines(next[INGREDIENT_LANE] ?? lines),
  });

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
    linesReordered ||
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
  // Advar før siden lastes på nytt eller forlates mens endringene ikke er lagret.
  useUnsavedChangesWarning(dirty);

  const hasNewIngredients = newIngredients.some((draft) => draft.name.trim().length > 0);
  const remainingLineCount =
    lines.filter((line) => !line.removed).length + additions.length + newIngredients.length;

  // Feltet som løftes ut og henger med pekeren (for den flytende «klonen» under render).
  const draggedStep = stepsDnd.dragId
    ? PHASES.flatMap((phase) => stepsByPhase[phase] ?? []).find(
        (step) => step.id === stepsDnd.dragId,
      )
    : undefined;
  const draggedLine = ingredientsDnd.dragId
    ? lines.find((line) => String(line.position) === ingredientsDnd.dragId)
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
      baseFingerprint,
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
      title={`${equipmentCategoryOf(name).label}. Dra for å endre rekkefølgen, eller slipp på et steg for å knytte utstyret til steget`}
    >
      <Icon name={equipmentCategoryOf(name).icon} size={13} />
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
              {data.servingsEstimated ? (
                <span className="em-faint" style={{ fontSize: 12, fontWeight: 400 }}>
                  Kilden oppgir ikke antallet. Det vises som et anslag.
                </span>
              ) : null}
              {data.servingsRange ? (
                <span className="em-faint" style={{ fontSize: 12, fontWeight: 400 }}>
                  Kilden oppgir {servingsLabel(data)}. Et annet tall vises i stedet for intervallet.
                </span>
              ) : null}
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
        lede="Endre mengder, fjern linjer eller legg til ingredienser. Dra i håndtaket for å endre rekkefølgen. Skår, næring og pris beregnes automatisk på nytt – de kan ikke overstyres."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {lines.map((line, index) => {
            const dragged = ingredientsDnd.dragId === String(line.position);
            const handle = ingredientsDnd.handleProps(String(line.position));
            return (
              <div
                key={line.position}
                ref={ingredientsDnd.registerItem(String(line.position))}
                style={
                  dragged
                    ? {
                        // Placeholderen der ingrediensen lå (og der den lander om man slipper her).
                        height: ingredientsDnd.clone?.height,
                        borderRadius: "var(--em-r)",
                        border: "2px dashed var(--em-accent, #c26b4d)",
                        background: "var(--em-data-bg, rgba(194,107,77,0.07))",
                      }
                    : {
                        ...cardStyle,
                        opacity: line.removed ? 0.45 : 1,
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }
                }
              >
                {dragged ? null : (
                  <>
                    {line.section && (index === 0 || lines[index - 1]?.section !== line.section) ? (
                      <div className="em-eyebrow">{line.section}</div>
                    ) : null}
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}
                    >
                      <span
                        {...handle}
                        title="Dra for å endre rekkefølgen"
                        aria-label={`Dra for å endre rekkefølgen på ${line.name}`}
                        style={{
                          ...handle.style,
                          alignSelf: "flex-start",
                          color: "var(--em-ink-3)",
                          fontSize: 15,
                          lineHeight: 1,
                          padding: "3px 2px",
                        }}
                      >
                        ⠿
                      </span>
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
                                prev.map((l, i) =>
                                  i === index ? { ...l, qty: event.target.value } : l,
                                ),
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
                                  i === index
                                    ? { ...l, unit: event.target.value as DisplayUnit }
                                    : l,
                                ),
                              )
                            }
                            aria-label={`Enhet for ${line.name}`}
                            style={{ ...inputStyle, width: "auto" }}
                            disabled={line.units.length <= 1}
                          >
                            {(line.units.length > 0
                              ? line.units
                              : line.unit
                                ? [line.unit]
                                : []
                            ).map((unit) => (
                              <option key={unit} value={unit}>
                                {unitLabel(line, unit)}
                              </option>
                            ))}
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
                            prev.map((l, i) =>
                              i === index ? { ...l, note: event.target.value } : l,
                            ),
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
                        substitutions={data.substitutions.filter(
                          (sub) => sub.position === line.position,
                        )}
                      />
                    ) : null}
                  </>
                )}
              </div>
            );
          })}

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
        lede="Legg til, fjern eller endre rekkefølgen (dra). Dra et utstyr bort på et steg for å vise det der – det blir liggende i listen og kan brukes i flere steg. Ikonet viser kategorien, som settes ut fra navnet; ukjent utstyr vises under «Annet»."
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
                const dragged = stepsDnd.dragId === step.id;
                const handle = stepsDnd.handleProps(step.id);
                return (
                  <div
                    key={step.id}
                    ref={stepsDnd.registerItem(step.id)}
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
                            height: stepsDnd.clone?.height,
                            borderRadius: "var(--em-r)",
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
                          {...handle}
                          title="Dra for å flytte steget"
                          aria-label="Dra for å flytte steget"
                          style={{
                            ...handle.style,
                            alignSelf: "flex-start",
                            padding: "4px 2px",
                            color: "var(--em-ink-3)",
                            fontSize: 15,
                            lineHeight: 1,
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
                                <Icon name={equipmentCategoryOf(name).icon} size={12} />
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
                ref={stepsDnd.registerLaneEnd(phase)}
                style={{
                  minHeight: stepsDnd.isEmptyLaneActive(phase) ? 44 : 0,
                  borderRadius: "var(--em-r)",
                  border: stepsDnd.isEmptyLaneActive(phase) ? "2px dashed var(--em-line)" : "none",
                  display: stepsDnd.isEmptyLaneActive(phase) ? "flex" : "block",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 12.5,
                  color: "var(--em-ink-3)",
                  transition: "min-height 120ms",
                }}
                aria-hidden="true"
              >
                {stepsDnd.isEmptyLaneActive(phase) ? "Slipp her" : null}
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

      {/* Det løftede steget som henger med pekeren mens man drar (boks-skygge signaliserer løftet). */}
      {stepsDnd.clone && draggedStep ? (
        <DragClone clone={stepsDnd.clone}>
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
                    <Icon name={equipmentCategoryOf(name).icon} size={12} />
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
        </DragClone>
      ) : null}

      {/* Den løftede ingredienslinjen som henger med pekeren mens man drar. */}
      {ingredientsDnd.clone && draggedLine ? (
        <DragClone clone={ingredientsDnd.clone}>
          <span
            style={{
              alignSelf: "flex-start",
              padding: "2px 2px",
              color: "var(--em-ink-3)",
              fontSize: 15,
              lineHeight: 1,
            }}
          >
            ⠿
          </span>
          <div style={{ flex: 1, overflow: "hidden" }}>
            <span style={{ fontWeight: 600, fontSize: 14.5 }}>{lowerFirst(draggedLine.name)}</span>
            {!draggedLine.unspecified && draggedLine.qty ? (
              <span className="em-faint" style={{ fontSize: 12.5 }}>
                {" "}
                · {draggedLine.qty}{" "}
                {draggedLine.unit ? unitLabel(draggedLine, draggedLine.unit) : ""}
              </span>
            ) : null}
          </div>
        </DragClone>
      ) : null}
    </div>
  );
}

/** Den flytende «klonen» som henger med pekeren under et drag (felles for steg og ingredienser). */
function DragClone({
  clone,
  children,
}: {
  clone: { left: number; top: number; width: number; height: number };
  children: ReactNode;
}) {
  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        left: clone.left,
        top: clone.top,
        width: clone.width,
        height: clone.height,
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
      {children}
    </div>
  );
}
