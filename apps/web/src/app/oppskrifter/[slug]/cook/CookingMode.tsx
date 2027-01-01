"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { EquipmentGroup, PreparationSpan, RecipeStep, StepKind } from "@etisk-mat/domain";
import { Icon, Illustration } from "@etisk-mat/ui";
import { EquipmentGroups } from "@/components/EquipmentGroups";
import { commaList, lowerFirst } from "@/lib/text";
import type { LineSubstitutionView } from "@/data/recipe-substitutions";
import type { GlobalSubstitutionView } from "@/lib/preferences/global-substitutions";
import { CookedReceipt, useCookedRegistration, type PlannedCooking } from "./CookedReceipt";
import { StepTimer } from "./StepTimer";
import { TimerStrip } from "./TimerStrip";
import { useCookingTimers } from "./useCookingTimers";
import { useHiddenOnDevice } from "./useHiddenOnDevice";

/** Norske etiketter for steg-typene. */
const KIND_LABELS_NB: Record<StepKind, string> = {
  preheat: "Forvarming",
  gather_ingredients: "Finn frem",
  gather_equipment: "Utstyr",
  prep: "Klargjøring",
  measure: "Oppmåling",
  combine: "Blanding",
  cook: "Tilbereding",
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
  /** Mengde, f.eks. «200 g». Utelatt når det ikke er noen mengde å måle opp (ADR 0054). */
  quantity?: string;
  optional: boolean;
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
 * som ikke står i stegteksten (ADR 0145), så håndfri-modus skal høre nøyaktig det samme som vises.
 * Alle andre steg leses ordrett.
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

const EQUIPMENT_HIDDEN_KEY = "etisk-mat:cook:skjul-utstyr";
const PREPARATION_HIDDEN_KEY = "etisk-mat:cook:skjul-forberedelser";

/** Forberedelser som må settes i gang i tide. De nevnes også når forberedelsene er skjult, så ovnen ikke glemmes. */
const needsHeadStart = (step: RecipeStep): boolean =>
  step.kind === "preheat" || step.kind === "wait" || step.timer !== undefined;

const NO_EQUIPMENT: readonly EquipmentGroup[] = [];

export function CookingMode({
  recipeSlug,
  recipeTitle,
  steps,
  gatherGroups,
  equipmentGroups = NO_EQUIPMENT,
  preparation,
  portionsNote,
  planned: plannedAtStart = null,
}: {
  recipeSlug: string;
  recipeTitle: string;
  /** Stegene med bare det utstyret og de ferdighetstegnene som skal vises (`withPresentedDetails`). */
  steps: RecipeStep[];
  gatherGroups: GatherGroup[];
  /** Utstyrsoversikten som kan krysses av i utstyrs-steget, gruppert som på oppskriftssiden. */
  equipmentGroups?: readonly EquipmentGroup[];
  /** Hvor i `steps` forberedelsene står, når oppskriften har en egen del med dem. Da kan de skjules. */
  preparation?: PreparationSpan;
  /** Antallet porsjoner når det er et annet enn oppskriften oppgir, og tilbehøret brukeren har valgt i kalenderen. */
  portionsNote?: string;
  /** Satt når retten er planlagt i kalenderen. Da registreres den som laget når den er ferdig. */
  planned?: PlannedCooking | null;
}) {
  const storageKey = `etisk-mat:cook:${recipeSlug}`;
  const [current, setCurrent] = useState(0);
  const { timers, now, isRunning, start, dismiss, dismissFinished } = useCookingTimers(
    `${storageKey}:timere`,
  );
  const [gathered, setGathered] = useState<ReadonlySet<number>>(new Set());
  const [gatheredEquipment, setGatheredEquipment] = useState<ReadonlySet<number>>(new Set());
  const { hidden: equipmentHidden, toggle: toggleEquipmentHidden } =
    useHiddenOnDevice(EQUIPMENT_HIDDEN_KEY);
  const {
    hidden: preparationHidden,
    toggle: togglePreparationHidden,
    showOnce: showPreparationOnce,
  } = useHiddenOnDevice(PREPARATION_HIDDEN_KEY);
  const [completed, setCompleted] = useState<ReadonlySet<number>>(new Set());
  const [finished, setFinished] = useState(false);
  // Holdes fast fra start. Siden hentes på nytt når noe lagres, og da kan retten være fjernet på en annen enhet.
  const [planned] = useState(plannedAtStart);
  const registration = useCookedRegistration(planned);
  const { register } = registration;
  const [readAloud, setReadAloud] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const startedAt = useRef<number | null>(null);
  const [measuredMinutes, setMeasuredMinutes] = useState<number | null>(null);
  // Hvilke steg-indekser som allerede har gått automatisk videre (så man fritt kan navigere tilbake).
  const didAutoAdvance = useRef<Set<number>>(new Set());
  // Steg der noe manglet mens man så på: bare det SISTE krysset går videre, ikke en ferdig liste man
  // åpner igjen (etter ny lasting eller ved å gå tilbake).
  const seenIncomplete = useRef<Set<number>>(new Set());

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

  const isPreparation = (index: number): boolean =>
    preparation !== undefined && index >= preparation.start && index < preparation.end;
  // Skjulte forberedelser er ett stopp i veiledningen. Stegene er der fortsatt, og ingen av dem regnes som gjort.
  const hiddenPreparation = preparationHidden ? preparation : undefined;
  const collapsed = isPreparation(current) ? hiddenPreparation : undefined;
  const headStartTexts = useMemo(
    () =>
      collapsed
        ? steps
            .slice(collapsed.start, collapsed.end)
            .filter(needsHeadStart)
            .map(({ text }) => text)
        : [],
    [collapsed, steps],
  );

  const goPrev = useCallback(
    () =>
      setCurrent((index) => {
        // Bakover til skjulte forberedelser: stå på det første, så de vises derfra hvis de hentes frem.
        if (index === hiddenPreparation?.end) return hiddenPreparation.start;
        const isHidden =
          hiddenPreparation && index > hiddenPreparation.start && index < hiddenPreparation.end;
        return Math.max(0, (isHidden ? hiddenPreparation.start : index) - 1);
      }),
    [hiddenPreparation],
  );
  const finish = useCallback(() => {
    setFinished(true);
    setMeasuredMinutes(cookingMinutes(startedAt.current));
    register();
  }, [register]);

  const goNext = useCallback(() => {
    if (collapsed) {
      setCurrent(collapsed.end);
      return;
    }
    setCompleted((prev) => {
      const next = new Set(prev);
      next.add(current);
      return next;
    });
    if (current >= steps.length - 1) finish();
    else setCurrent(current + 1);
  }, [collapsed, current, finish, steps.length]);

  const resetProgress = useCallback(() => {
    setCurrent(0);
    setGathered(new Set());
    setGatheredEquipment(new Set());
    setCompleted(new Set());
    startedAt.current = Date.now();
    didAutoAdvance.current = new Set();
    seenIncomplete.current = new Set();
    dismissFinished();
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignorer.
    }
  }, [storageKey, dismissFinished]);

  // Tastatur-navigasjon: pil opp/venstre + backspace = forrige, pil ned/høyre + mellomrom = neste.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (finished) return;
      const target = event.target as HTMLElement | null;
      // Den som skriver i et felt, blar ikke i stegene.
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      const inControl = target instanceof HTMLButtonElement;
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

  // Hold skjermen våken mens man lager mat, og etterpå så lenge en timer går (best-effort; ignoreres der det ikke
  // støttes).
  const keepAwake = !finished || isRunning;
  useEffect(() => {
    if (!keepAwake) return;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: string) => Promise<{ release: () => Promise<void> }> };
    };
    const lock = nav.wakeLock?.request("screen");
    lock?.catch(() => undefined);
    return () => {
      // Venter på låsen, så den slippes også når svaret kommer etter at den ikke trengs.
      void lock?.then((sentinel) => sentinel.release()).catch(() => undefined);
    };
  }, [keepAwake]);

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
    speakText(
      collapsed
        ? ["Forberedelsene er skjult.", ...headStartTexts.map((text) => `Husk: ${text}`)].join(" ")
        : spokenTextForStep(active, equipmentGroups),
    );
    return () => cancelSpeech();
  }, [current, readAloud, finished, steps, equipmentGroups, collapsed, headStartTexts]);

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

  // Retten er ferdig, så neste gang begynner den på nytt. Siden blir stående til kokken selv går videre.
  useEffect(() => {
    if (!finished) return;
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignorer.
    }
  }, [finished, storageKey]);

  const toggleGathered = useCallback((position: number) => {
    setGathered((prev) => {
      const next = new Set(prev);
      if (next.has(position)) next.delete(position);
      else next.add(position);
      return next;
    });
  }, []);

  const toggleGatheredEquipment = useCallback((index: number) => {
    setGatheredEquipment((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }, []);

  const openStep = (stepId: string) => {
    const index = steps.findIndex(({ id }) => id === stepId);
    if (index === -1) return;
    if (isPreparation(index)) showPreparationOnce();
    setCurrent(index);
  };
  // Står også på avslutningen, så en timer som piper der, har et navn og kan lukkes.
  const timerStrip = (
    <TimerStrip
      timers={timers}
      now={now}
      onDismiss={dismiss}
      {...(finished ? {} : { onOpen: openStep })}
    />
  );

  if (finished) {
    return (
      <div className="em-app emd-cook-screen">
        <div className="emd-cook">
          <div className="emd-cook__end">
            <Illustration name="ferdig-matlaging" height={208} />
            <h1 className="em-display emd-cook__endtitle">Vel bekomme!</h1>
            {planned ? (
              <CookedReceipt
                planned={planned}
                measuredMinutes={measuredMinutes}
                {...registration}
              />
            ) : (
              <Link href="/oppskrifter" className="em-btn em-btn--primary">
                Til oppskriftene
              </Link>
            )}
          </div>
          {timerStrip}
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
  const firstShown = collapsed?.start ?? current;
  const nextIndex = collapsed?.end ?? current + 1;
  const isPreviousHidden = current === hiddenPreparation?.end;
  const progress = Math.round(((firstShown + 1) / steps.length) * 100);
  const previewAt = (index: number): string =>
    hiddenPreparation && isPreparation(index)
      ? "Forberedelsene (skjult)"
      : stepPreview(steps[index]);
  const showChecklist = step.kind === "gather_ingredients" && gatherGroups.length > 0;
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
                Steg {firstShown + 1}
                {collapsed ? `–${collapsed.end}` : ""} av {steps.length}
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

          {firstShown > 0 ? (
            <button type="button" className="emd-cook__prev" onClick={goPrev}>
              <span className="em-eyebrow">
                ↑ Forrige
                {completed.has(firstShown - 1) && !isPreviousHidden ? " · ✓ fullført" : ""}
              </span>
              <span className="emd-cook__prevtext">{previewAt(firstShown - 1)}</span>
            </button>
          ) : null}

          <section className="emd-cook__stepcard">
            <div className="emd-cook__steptop">
              <span className={`em-chip em-chip--${collapsed ? "neutral" : KIND_CHIP[step.kind]}`}>
                {collapsed ? "Forberedelser" : KIND_LABELS_NB[step.kind]}
              </span>
              {completed.has(current) && !collapsed ? (
                <span className="emd-cook__done">
                  <Icon name="check" size={13} /> Fullført
                </span>
              ) : null}
              {isPreparation(current) ? (
                <button
                  type="button"
                  className="emd-cook__ctrl emd-cook__toggle"
                  aria-expanded={!collapsed}
                  onClick={togglePreparationHidden}
                >
                  {collapsed ? "Vis forberedelsene" : "Skjul forberedelsene"}
                </button>
              ) : null}
            </div>

            {collapsed ? (
              <>
                <p className="emd-cook__steptext em-display">Forberedelsene er skjult.</p>
                {headStartTexts.map((text) => (
                  <p className="emd-cook__meta" key={text}>
                    <Icon name="clock" size={16} mono />
                    <span>Husk: {text}</span>
                  </p>
                ))}
              </>
            ) : showChecklist ? (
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
                                {item.name}
                                {item.optional ? (
                                  <span className="em-faint"> (valgfritt)</span>
                                ) : null}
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
                    className="emd-cook__ctrl emd-cook__toggle"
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

            {step.equipment.length > 0 && !showEquipmentChecklist && !collapsed ? (
              <p className="emd-cook__meta">
                <Icon name="utensils" size={16} /> Utstyr:{" "}
                {step.equipment.map(lowerFirst).join(", ")}
              </p>
            ) : null}
            {step.sensoryCue && !collapsed ? (
              <p className="emd-cook__cue">
                <Icon name="info" size={14} /> Tegn på at det er klart: {step.sensoryCue}
              </p>
            ) : null}

            {collapsed ? null : (
              <StepTimer
                key={step.id}
                step={step}
                title={stepPreview(step)}
                timer={timers.find((timer) => timer.stepId === step.id)}
                now={now}
                onStart={start}
              />
            )}
          </section>

          {isLast ? (
            <button type="button" className="emd-cook__finish" onClick={finish}>
              <Icon name="check" size={17} /> Ferdig!
            </button>
          ) : (
            <button type="button" className="emd-cook__next" onClick={goNext}>
              <span className="emd-cook__nexteyebrow">↓ Neste</span>
              <span className="emd-cook__nexttext">{previewAt(nextIndex)}</span>
            </button>
          )}
        </div>

        {timerStrip}
      </div>
    </div>
  );
}
