"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { EquipmentGroup, RecipeStep, StepKind } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { BreathingLogo } from "@/components/BreathingLogo";
import { EquipmentGroups } from "@/components/EquipmentGroups";
import { stepEquipmentWithoutContainers } from "@/lib/step-containers";
import { commaList, lowerFirst } from "@/lib/text";
import type { LineSubstitutionView } from "@/data/recipe-substitutions";
import type { GlobalSubstitutionView } from "@/lib/preferences/global-substitutions";
import { CookedReceipt, useCookedRegistration, type PlannedCooking } from "./CookedReceipt";

/** Norske etiketter for steg-typene. */
const KIND_LABELS_NB: Record<StepKind, string> = {
  preheat: "Forvarming",
  gather_ingredients: "Finn frem",
  gather_equipment: "Utstyr",
  prep: "Klargjøring",
  measure: "Oppmåling",
  combine: "Blanding",
  cook: "Steking",
  bake: "Steking i ovn",
  wait: "Venting",
  rest: "Hviling",
  serve: "Servering",
  note: "Merknad",
};

/** Visuell tone for steg-type-chip (designsystemet: data/accent/good/neutral). */
const KIND_CHIP: Record<StepKind, "neutral" | "data" | "accent" | "good"> = {
  preheat: "accent",
  gather_ingredients: "data",
  gather_equipment: "data",
  prep: "neutral",
  measure: "neutral",
  combine: "neutral",
  cook: "accent",
  bake: "accent",
  wait: "neutral",
  rest: "neutral",
  serve: "good",
  note: "neutral",
};

export interface GatherItem {
  /** Ingredienslinjens posisjon i oppskriften (stabil nøkkel for avkryssing). */
  position: number;
  name: string;
  /** Mengde, f.eks. «200 g». Utelatt for linjer med uspesifisert mengde (ADR 0054). */
  quantity?: string;
  /** Tilleggsopplysning, f.eks. «i terninger» – vises etter ingrediensnavnet. */
  note?: string;
  /** Linjenivå-substitusjoner (ADR 0124): vises som «↔ kan byttes med …» under ingrediensen. */
  substitutions?: LineSubstitutionView;
  /**
   * Anvendt GLOBAL bytte-preferanse (ADR 0045/0146): brukerens eget «bytt alltid X → Y»-valg. Vises
   * som «du bytter alltid til X (din preferanse)» – brukervalg, adskilt fra `substitutions`.
   */
  globalSubstitution?: GlobalSubstitutionView;
}

export interface GatherGroup {
  categoryLabel: string;
  items: GatherItem[];
}

interface ActiveTimer {
  key: string;
  label: string;
  totalSeconds: number;
  /** Absolutt slutt-tidspunkt (ms). Nedtelling utledes fra veggklokken så den tar igjen ved strupning. */
  endsAt: number;
  remaining: number;
  done: boolean;
}

function formatClock(seconds: number): string {
  const safe = Math.max(0, seconds);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/** Kort oppsummering av et steg til Forrige/Neste-knappene (hele teksten hvis den er kort). */
function stepPreview(step: RecipeStep | undefined): string {
  if (step === undefined) return "";
  if (step.kind === "gather_ingredients") return "Finn frem ingrediensene";
  if (step.kind === "gather_equipment") return "Finn frem utstyret";
  const text = step.text.trim();
  return text.length <= 70 ? text : `${text.slice(0, 69).trimEnd()}…`;
}

/**
 * Teksten som skal LESES OPP for et steg. For utstyrssteget speiler vi utstyrsoversikten
 * (`equipmentGroups`) i stedet for `step.text`: den kan inneholde navngitte mellomlagringsbeholdere
 * som ikke står i stegteksten (ADR 0145), så håndfri-modus skal høre nøyaktig det samme som vises. Alle andre steg leses ordrett (beholderbruken står allerede i teksten, R11).
 */
function spokenTextForStep(step: RecipeStep, equipmentGroups: readonly EquipmentGroup[]): string {
  if (step.kind === "gather_equipment" && equipmentGroups.length > 0) {
    const groups = equipmentGroups.map(
      ({ category, items }) => `${category.label}: ${commaList(items.map((item) => item.name))}.`,
    );
    return `Finn frem utstyret. ${groups.join(" ")}`;
  }
  return step.text;
}

/** Leser opp en tekst på norsk (best-effort; gjør ingenting uten tale-API). */
function speakText(text: string): void {
  try {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "nb-NO";
    synth.speak(utterance);
  } catch {
    // Tale ikke tilgjengelig – stille degradering.
  }
}

/** Stopper pågående opplesing. */
function cancelSpeech(): void {
  try {
    window.speechSynthesis?.cancel();
  } catch {
    // Ignorer.
  }
}

/** Kort pip når en timer er ferdig (best-effort; feiler stille uten lyd-API). */
function beep(): void {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    osc.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
    osc.onended = () => ctx.close();
  } catch {
    // Ingen lyd tilgjengelig – stille degradering.
  }
}

interface SavedProgress {
  /** Når matlagingen startet (millisekunder), så tiden kan foreslås når retten er ferdig. */
  startedAt?: number;
  current: number;
  gathered: number[];
  gatheredEquipment: number[];
  completed: number[];
}

/** Tiden siden start, når den er rimelig. En veiledning som sto åpen fra i går, sier ikke hvor lang tid maten tok. */
function cookingMinutes(startedAt: number | null): number | null {
  if (startedAt === null) return null;
  const minutes = Math.round((Date.now() - startedAt) / 60_000);
  return minutes >= 5 && minutes <= 300 ? minutes : null;
}

/** Om utstyrsoversikten er skjult. Gjelder alle oppskrifter, så valget gjøres bare én gang. */
const EQUIPMENT_HIDDEN_KEY = "etisk-mat:cook:skjul-utstyr";

const NO_EQUIPMENT: readonly EquipmentGroup[] = [];

export function CookingMode({
  recipeSlug,
  recipeTitle,
  steps,
  gatherGroups,
  equipmentGroups = NO_EQUIPMENT,
  containerLabelsById = {},
  portionsNote,
  planned: plannedAtStart = null,
}: {
  recipeSlug: string;
  recipeTitle: string;
  steps: RecipeStep[];
  gatherGroups: GatherGroup[];
  /** Utstyrsoversikten som kan krysses av i utstyrs-steget, gruppert som på oppskriftssiden. */
  equipmentGroups?: readonly EquipmentGroup[];
  /** id→etikett for navngitte mellomlagringsbeholdere (ADR 0145), til «hent fra …»-oppslag per steg. */
  containerLabelsById?: Readonly<Record<string, string>>;
  /** Satt når retten lages i et annet antall porsjoner enn oppskriften oppgir. */
  portionsNote?: string;
  /** Satt når retten er planlagt i kalenderen. Da registreres den som laget når den er ferdig. */
  planned?: PlannedCooking | null;
}) {
  const router = useRouter();
  const storageKey = `etisk-mat:cook:${recipeSlug}`;
  const [current, setCurrent] = useState(0);
  const [timers, setTimers] = useState<ActiveTimer[]>([]);
  const [gathered, setGathered] = useState<ReadonlySet<number>>(new Set());
  const [gatheredEquipment, setGatheredEquipment] = useState<ReadonlySet<number>>(new Set());
  const [equipmentHidden, setEquipmentHidden] = useState(false);
  const [completed, setCompleted] = useState<ReadonlySet<number>>(new Set());
  const [finished, setFinished] = useState(false);
  // Holdes fast fra start. Siden hentes på nytt når noe lagres, og da kan retten være fjernet på en annen enhet.
  const [planned] = useState(plannedAtStart);
  const registration = useCookedRegistration(planned);
  const { register } = registration;
  const [readAloud, setReadAloud] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const counter = useRef(0);
  const startedAt = useRef<number | null>(null);
  const [measuredMinutes, setMeasuredMinutes] = useState<number | null>(null);
  // Hvilke steg-indekser som allerede har gått automatisk videre (så man fritt kan navigere tilbake).
  const didAutoAdvance = useRef<Set<number>>(new Set());
  // Steg der noe manglet mens man så på: bare det SISTE krysset går videre, ikke en ferdig liste man
  // åpner igjen (etter ny lasting eller ved å gå tilbake).
  const seenIncomplete = useRef<Set<number>>(new Set());

  useEffect(() => {
    try {
      setEquipmentHidden(window.localStorage.getItem(EQUIPMENT_HIDDEN_KEY) === "1");
    } catch {
      // Ignorer utilgjengelig lagring.
    }
  }, []);

  // Hent lagret framdrift (lokalt i nettleseren) ved oppstart, så man kan fortsette der man slapp.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<SavedProgress>;
        const maxIndex = steps.length - 1;
        if (typeof saved.startedAt === "number") startedAt.current = saved.startedAt;
        if (typeof saved.current === "number") {
          const restored = Math.min(Math.max(0, saved.current), maxIndex);
          setCurrent(restored);
        }
        if (Array.isArray(saved.gathered)) setGathered(new Set(saved.gathered));
        if (Array.isArray(saved.gatheredEquipment))
          setGatheredEquipment(new Set(saved.gatheredEquipment));
        if (Array.isArray(saved.completed)) setCompleted(new Set(saved.completed));
      }
    } catch {
      // Ignorer ugyldig/utilgjengelig lagring.
    }
    startedAt.current ??= Date.now();
    setHydrated(true);
    // Kjøres ved oppstart per oppskrift (storageKey er stabil for en gitt slug).
  }, [storageKey, steps.length]);

  // Lagre framdrift når den endres (etter hydrering, og ikke etter at retten er fullført).
  useEffect(() => {
    if (!hydrated || finished) return;
    try {
      const payload: SavedProgress = {
        startedAt: startedAt.current ?? undefined,
        current,
        gathered: [...gathered],
        gatheredEquipment: [...gatheredEquipment],
        completed: [...completed],
      };
      window.localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // Ignorer.
    }
  }, [hydrated, finished, current, gathered, gatheredEquipment, completed, storageKey]);

  const totalGather = useMemo(
    () => gatherGroups.reduce((sum, group) => sum + group.items.length, 0),
    [gatherGroups],
  );

  const equipmentItems = useMemo(
    () => equipmentGroups.flatMap((group) => group.items),
    [equipmentGroups],
  );
  const equipmentFound = equipmentItems.filter((item) =>
    gatheredEquipment.has(item.position),
  ).length;

  const lastIndex = steps.length - 1;
  const step = steps[current];

  const goPrev = useCallback(() => setCurrent((index) => Math.max(0, index - 1)), []);
  const finish = useCallback(() => {
    setFinished(true);
    setMeasuredMinutes(cookingMinutes(startedAt.current));
    register();
  }, [register]);

  const goNext = useCallback(() => {
    setCompleted((prev) => {
      const next = new Set(prev);
      next.add(current);
      return next;
    });
    if (current >= steps.length - 1) finish();
    else setCurrent(current + 1);
  }, [current, finish, steps.length]);

  const resetProgress = useCallback(() => {
    setCurrent(0);
    setGathered(new Set());
    setGatheredEquipment(new Set());
    setCompleted(new Set());
    startedAt.current = Date.now();
    didAutoAdvance.current = new Set();
    seenIncomplete.current = new Set();
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignorer.
    }
  }, [storageKey]);

  // Teller ned alle løpende timere hvert sekund ut fra VEGGKLOKKEN (tar igjen ved bakgrunns-strupning).
  useEffect(() => {
    const id = window.setInterval(() => {
      setTimers((prev) => {
        let anyDone = false;
        const next = prev.map((timer) => {
          if (timer.done) return timer;
          const remaining = Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
          if (remaining <= 0) {
            anyDone = true;
            return { ...timer, remaining: 0, done: true };
          }
          return { ...timer, remaining };
        });
        if (anyDone) beep();
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Tastatur-navigasjon: pil opp/venstre + backspace = forrige, pil ned/høyre + mellomrom = neste.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (finished) return;
      const target = event.target as HTMLElement | null;
      const inControl =
        target instanceof HTMLButtonElement ||
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement;
      switch (event.key) {
        case "ArrowLeft":
        case "ArrowUp":
          event.preventDefault();
          goPrev();
          break;
        case "ArrowRight":
        case "ArrowDown":
          event.preventDefault();
          goNext();
          break;
        case " ":
          // La mellomrom få lov til å krysse av et fokusert listeelement.
          if (inControl) return;
          event.preventDefault();
          goNext();
          break;
        case "Backspace":
          event.preventDefault();
          goPrev();
          break;
        default:
          break;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [finished, goNext, goPrev]);

  // Hold skjermen våken mens man lager mat (best-effort; ignoreres der det ikke støttes).
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: string) => Promise<{ release: () => Promise<void> }> };
    };
    nav.wakeLock
      ?.request("screen")
      .then((sentinel) => {
        lock = sentinel;
      })
      .catch(() => undefined);
    return () => {
      void lock?.release().catch(() => undefined);
    };
  }, []);

  // Les opp gjeldende steg når opplesing er på (og ved hvert stegbytte). Stopper ved av/avslutning.
  useEffect(() => {
    if (!readAloud || finished) {
      cancelSpeech();
      return;
    }
    const active = steps[current];
    if (active === undefined) return;
    // Les hele teksten – for «Finn frem»-steget inneholder den selve lista (mengder + ingredienser),
    // som er nettopp det håndfri-modus trenger. Utstyrssteget leses fra utstyrsoversikten, som
    // kan inneholde navngitte beholdere utenfor stegteksten (ADR 0145).
    speakText(spokenTextForStep(active, equipmentGroups));
    return () => cancelSpeech();
  }, [current, readAloud, finished, steps, equipmentGroups]);

  // Gå automatisk videre i det øyeblikket ALT som skal finnes frem er krysset av
  // (gjelder både ingrediens- og utstyrs-steget, og kun én gang per steg).
  useEffect(() => {
    if (!hydrated || step === undefined || didAutoAdvance.current.has(current)) return;
    let allChecked = false;
    if (step.kind === "gather_ingredients") {
      allChecked = totalGather > 0 && gathered.size >= totalGather;
    } else if (step.kind === "gather_equipment") {
      allChecked = equipmentItems.length > 0 && equipmentFound >= equipmentItems.length;
    } else {
      return;
    }
    if (!allChecked) {
      seenIncomplete.current.add(current);
      return;
    }
    if (!seenIncomplete.current.has(current)) return;
    didAutoAdvance.current.add(current);
    const id = window.setTimeout(() => goNext(), 500);
    return () => window.clearTimeout(id);
  }, [
    hydrated,
    gathered,
    equipmentFound,
    step,
    current,
    totalGather,
    equipmentItems.length,
    goNext,
  ]);

  // Nullstill lagret framdrift og gå tilbake til oppskriftene. En planlagt rett har en registrering som kan angres,
  // så der blir siden stående.
  useEffect(() => {
    if (!finished) return;
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignorer.
    }
    if (!planned) router.push("/oppskrifter");
  }, [finished, planned, router, storageKey]);

  const toggleGathered = useCallback((position: number) => {
    setGathered((prev) => {
      const next = new Set(prev);
      if (next.has(position)) next.delete(position);
      else next.add(position);
      return next;
    });
  }, []);

  const toggleEquipmentHidden = () => {
    const hidden = !equipmentHidden;
    setEquipmentHidden(hidden);
    try {
      window.localStorage.setItem(EQUIPMENT_HIDDEN_KEY, hidden ? "1" : "0");
    } catch {
      // Ignorer.
    }
  };

  const toggleGatheredEquipment = useCallback((index: number) => {
    setGatheredEquipment((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }, []);

  const startTimer = useCallback((target: RecipeStep) => {
    if (!target.timer) return;
    counter.current += 1;
    const { durationSeconds, label } = target.timer;
    setTimers((prev) => [
      ...prev,
      {
        key: `${target.id}-${counter.current}`,
        label,
        totalSeconds: durationSeconds,
        endsAt: Date.now() + durationSeconds * 1000,
        remaining: durationSeconds,
        done: false,
      },
    ]);
  }, []);

  const dismissTimer = useCallback((key: string) => {
    setTimers((prev) => prev.filter((timer) => timer.key !== key));
  }, []);

  if (finished) {
    return (
      <div className="em-app emd-cook-screen">
        <div className="emd-cook">
          <div className="emd-cook__end">
            <span className="emd-cook__endmark">
              {/* Logoen puster (rolig) – som ellers i appen. */}
              <BreathingLogo size={36} tone="clay" calm respectReducedMotion />
            </span>
            {planned ? (
              <CookedReceipt
                planned={planned}
                measuredMinutes={measuredMinutes}
                {...registration}
              />
            ) : (
              <p className="em-faint" style={{ fontSize: 13 }}>
                Tar deg tilbake til oppskriftene …
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (step === undefined) {
    return (
      <div className="em-app emd-cook-screen">
        <div className="emd-cook">
          <div className="emd-cook__main">
            <p className="em-muted">Ingen steg å vise.</p>
          </div>
        </div>
      </div>
    );
  }

  const isLast = current === lastIndex;
  const progress = Math.round(((current + 1) / steps.length) * 100);
  const runningTimer = timers.find((timer) => !timer.done);
  const showChecklist = step.kind === "gather_ingredients" && gatherGroups.length > 0;
  const stepEquipment = stepEquipmentWithoutContainers(step, containerLabelsById);
  const showEquipmentChecklist = step.kind === "gather_equipment" && equipmentItems.length > 0;

  return (
    <div className="em-app emd-cook-screen">
      <div className="emd-cook">
        <div className="emd-cook__main">
          <header className="emd-cook__head">
            <div className="emd-cook__bar">
              <Link href={`/oppskrifter/${recipeSlug}`} className="emd-cook__exit">
                <Icon name="close" size={14} /> Avslutt veiledning
              </Link>
              <div className="emd-cook__controls">
                {planned && !isLast ? (
                  <button type="button" className="emd-cook__ctrl" onClick={finish}>
                    <Icon name="check" size={13} /> Ferdig!
                  </button>
                ) : null}
                {current > 0 ||
                completed.size > 0 ||
                gathered.size > 0 ||
                gatheredEquipment.size > 0 ? (
                  <button type="button" className="emd-cook__ctrl" onClick={resetProgress}>
                    <Icon name="restart" size={13} /> Start på nytt
                  </button>
                ) : null}
                <button
                  type="button"
                  className={`emd-cook__ctrl${readAloud ? " is-on" : ""}`}
                  aria-pressed={readAloud}
                  onClick={() => setReadAloud((on) => !on)}
                >
                  <Icon name="sound" size={14} /> Les opp · {readAloud ? "på" : "av"}
                </button>
              </div>
            </div>
            <h1 className="emd-cook__title em-display">{recipeTitle}</h1>
            {portionsNote ? <p className="em-muted emd-cook__portions">{portionsNote}</p> : null}
            <div className="emd-cook__progresshead">
              <span className="em-eyebrow">
                Steg {current + 1} av {steps.length}
              </span>
              <span className="em-faint" style={{ fontSize: 12 }}>
                {progress}%
              </span>
            </div>
            <div className="emd-cook__progress">
              <span style={{ width: `${progress}%` }} />
            </div>
            <p className="em-faint emd-cook__tips">
              Tips: piltaster, mellomrom (neste) eller backspace (forrige).
            </p>
          </header>

          {current > 0 ? (
            <button type="button" className="emd-cook__prev" onClick={goPrev}>
              <span className="em-eyebrow">
                ↑ Forrige{completed.has(current - 1) ? " · ✓ fullført" : ""}
              </span>
              <span className="emd-cook__prevtext">{stepPreview(steps[current - 1])}</span>
            </button>
          ) : null}

          <section className="emd-cook__stepcard">
            <div className="emd-cook__steptop">
              <span className={`em-chip em-chip--${KIND_CHIP[step.kind]}`}>
                {KIND_LABELS_NB[step.kind]}
              </span>
              {completed.has(current) ? (
                <span className="emd-cook__done">
                  <Icon name="check" size={13} /> Fullført
                </span>
              ) : null}
            </div>

            {showChecklist ? (
              <div className="emd-gather">
                <p className="emd-cook__steptext em-display">Finn frem — kryss av etter hvert.</p>
                {gatherGroups.map((group) => (
                  <div className="emd-gather__group" key={group.categoryLabel}>
                    <div className="em-eyebrow">{group.categoryLabel}</div>
                    <ul className="emd-gather__list">
                      {group.items.map((item) => {
                        const checked = gathered.has(item.position);
                        return (
                          <li key={item.position}>
                            <button
                              type="button"
                              className={`emd-gather__item${checked ? " is-checked" : ""}`}
                              aria-pressed={checked}
                              onClick={() => toggleGathered(item.position)}
                            >
                              <span className="emd-gather__box">
                                {checked ? <Icon name="check" size={13} /> : null}
                              </span>
                              <span className="emd-gather__label">
                                {item.quantity ? (
                                  <>
                                    <span className="emd-gather__qty">{item.quantity}</span>{" "}
                                  </>
                                ) : null}
                                {lowerFirst(item.name)}
                                {item.note ? (
                                  <span className="em-faint"> · {item.note}</span>
                                ) : null}
                                {item.substitutions ? (
                                  <span
                                    className="em-faint"
                                    style={{ display: "block", fontSize: 11.5, marginTop: 2 }}
                                  >
                                    ↔ kan byttes med:{" "}
                                    {item.substitutions.alternatives
                                      .map((alt) => lowerFirst(alt.name))
                                      .join(", ")}
                                    {item.substitutions.isExampleData ? " (eksempel)" : ""}
                                  </span>
                                ) : null}
                                {item.globalSubstitution ? (
                                  <span
                                    className="em-faint"
                                    style={{
                                      display: "block",
                                      fontSize: 11.5,
                                      marginTop: 2,
                                      color: "var(--em-data-ink)",
                                    }}
                                  >
                                    ↔ du bytter alltid til{" "}
                                    {lowerFirst(item.globalSubstitution.toName)} (din preferanse)
                                  </span>
                                ) : null}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            ) : showEquipmentChecklist ? (
              <div className="emd-gather">
                <p className="emd-cook__steptext em-display">
                  Finn frem utstyret — kryss av etter hvert.
                </p>
                <div className="emd-gather__toolbar">
                  <span className="em-faint">
                    {equipmentFound} av {equipmentItems.length} funnet frem
                  </span>
                  <button
                    type="button"
                    className="emd-cook__ctrl"
                    aria-expanded={!equipmentHidden}
                    aria-controls="utstyrsoversikt"
                    onClick={toggleEquipmentHidden}
                  >
                    {equipmentHidden ? "Vis utstyret" : "Skjul utstyret"}
                  </button>
                </div>
                <div id="utstyrsoversikt" hidden={equipmentHidden}>
                  <EquipmentGroups groups={equipmentGroups} heading="h2">
                    {(items) => (
                      <ul className="emd-gather__list emd-gather__list--compact">
                        {items.map(({ name, position }) => {
                          const checked = gatheredEquipment.has(position);
                          return (
                            <li key={position}>
                              <button
                                type="button"
                                className={`emd-gather__item${checked ? " is-checked" : ""}`}
                                aria-pressed={checked}
                                onClick={() => toggleGatheredEquipment(position)}
                              >
                                <span className="emd-gather__box">
                                  {checked ? <Icon name="check" size={13} /> : null}
                                </span>
                                <span className="emd-gather__label">{lowerFirst(name)}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </EquipmentGroups>
                </div>
              </div>
            ) : (
              <p className="emd-cook__steptext em-display">{step.text}</p>
            )}

            {stepEquipment.length > 0 && !showEquipmentChecklist ? (
              <p className="emd-cook__meta">
                <Icon name="utensils" size={16} /> Utstyr:{" "}
                {stepEquipment.map(lowerFirst).join(", ")}
              </p>
            ) : null}
            {step.introducesContainers.length > 0 ? (
              <p className="emd-cook__meta">
                <Icon name="bowl" size={16} /> Ha klart i:{" "}
                {step.introducesContainers.map((container) => container.label).join(", ")}
              </p>
            ) : null}
            {step.usesContainerIds.length > 0 ? (
              <p className="emd-cook__meta">
                <Icon name="bowl" size={16} /> Hent fra:{" "}
                {step.usesContainerIds.map((id) => containerLabelsById[id] ?? id).join(", ")}
              </p>
            ) : null}
            {step.sensoryCue ? (
              <p className="emd-cook__cue">
                <Icon name="info" size={14} /> Tegn på at det er klart: {step.sensoryCue}
              </p>
            ) : null}

            {step.timer ? (
              runningTimer ? (
                <button type="button" className="emd-cook__timerbtn is-disabled" disabled>
                  <Icon name="clock" size={15} mono /> Vent til forrige timer er ferdig om{" "}
                  {formatClock(runningTimer.remaining)}
                </button>
              ) : (
                <button
                  type="button"
                  className="emd-cook__timerbtn"
                  onClick={() => startTimer(step)}
                >
                  <Icon name="clock" size={15} mono /> Start timer (
                  {formatClock(step.timer.durationSeconds)})
                </button>
              )
            ) : null}
          </section>

          {isLast ? (
            <button type="button" className="emd-cook__finish" onClick={finish}>
              <Icon name="check" size={17} /> Ferdig!
            </button>
          ) : (
            <button type="button" className="emd-cook__next" onClick={goNext}>
              <span className="emd-cook__nexteyebrow">↓ Neste</span>
              <span className="emd-cook__nexttext">{stepPreview(steps[current + 1])}</span>
            </button>
          )}
        </div>

        {timers.length > 0 ? (
          <div className="emd-cook__timers">
            <div className="emd-cook__timersinner">
              {timers.map((timer) => (
                <div key={timer.key} className={`emd-timerchip${timer.done ? " is-done" : ""}`}>
                  <Icon name="clock" size={14} />
                  <span className="emd-timerchip__label">{timer.label}</span>
                  <span className="em-mono emd-timerchip__clock">
                    {timer.done ? "Ferdig!" : formatClock(timer.remaining)}
                  </span>
                  <button
                    type="button"
                    className="emd-timerchip__x"
                    aria-label="Lukk timer"
                    onClick={() => dismissTimer(timer.key)}
                  >
                    <Icon name="close" size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
