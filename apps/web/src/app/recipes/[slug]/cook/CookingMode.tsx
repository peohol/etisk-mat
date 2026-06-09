"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { RecipeStep, StepKind } from "@etisk-mat/domain";
import { lowerFirst } from "@/lib/text";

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

const BLESSING = "Måtte denne maten gi deg energi til å gjøre noe godt for andre og deg selv🙏";

export interface GatherItem {
  /** Ingredienslinjens posisjon i oppskriften (stabil nøkkel for avkryssing). */
  position: number;
  name: string;
  /** Mengde + evt. notat, f.eks. «200 g (revet)». */
  quantity: string;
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
  const text = step.text.trim();
  return text.length <= 70 ? text : `${text.slice(0, 69).trimEnd()}…`;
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
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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
  current: number;
  gathered: number[];
  completed: number[];
}

export function CookingMode({
  recipeSlug,
  recipeTitle,
  steps,
  gatherGroups,
}: {
  recipeSlug: string;
  recipeTitle: string;
  steps: RecipeStep[];
  gatherGroups: GatherGroup[];
}) {
  const router = useRouter();
  const storageKey = `etisk-mat:cook:${recipeSlug}`;
  const [current, setCurrent] = useState(0);
  const [timers, setTimers] = useState<ActiveTimer[]>([]);
  const [gathered, setGathered] = useState<ReadonlySet<number>>(new Set());
  const [completed, setCompleted] = useState<ReadonlySet<number>>(new Set());
  const [finished, setFinished] = useState(false);
  const [readAloud, setReadAloud] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const counter = useRef(0);
  const didAutoAdvance = useRef(false);

  // Hent lagret framdrift (lokalt i nettleseren) ved oppstart, så man kan fortsette der man slapp.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<SavedProgress>;
        const maxIndex = steps.length - 1;
        if (typeof saved.current === "number") {
          setCurrent(Math.min(Math.max(0, saved.current), maxIndex));
          if (saved.current > 0) didAutoAdvance.current = true;
        }
        if (Array.isArray(saved.gathered)) setGathered(new Set(saved.gathered));
        if (Array.isArray(saved.completed)) setCompleted(new Set(saved.completed));
      }
    } catch {
      // Ignorer ugyldig/utilgjengelig lagring.
    }
    setHydrated(true);
    // Kjøres ved oppstart per oppskrift (storageKey er stabil for en gitt slug).
  }, [storageKey, steps.length]);

  // Lagre framdrift når den endres (etter hydrering, og ikke etter at retten er fullført).
  useEffect(() => {
    if (!hydrated || finished) return;
    try {
      const payload: SavedProgress = {
        current,
        gathered: [...gathered],
        completed: [...completed],
      };
      window.localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // Ignorer.
    }
  }, [hydrated, finished, current, gathered, completed, storageKey]);

  const totalGather = useMemo(
    () => gatherGroups.reduce((sum, group) => sum + group.items.length, 0),
    [gatherGroups],
  );

  const lastIndex = steps.length - 1;
  const step = steps[current];

  const goPrev = useCallback(() => setCurrent((index) => Math.max(0, index - 1)), []);
  const goNext = useCallback(() => {
    setCompleted((prev) => {
      const next = new Set(prev);
      next.add(current);
      return next;
    });
    if (current >= steps.length - 1) setFinished(true);
    else setCurrent(current + 1);
  }, [current, steps.length]);

  const resetProgress = useCallback(() => {
    setCurrent(0);
    setGathered(new Set());
    setCompleted(new Set());
    didAutoAdvance.current = false;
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
    // som er nettopp det håndfri-modus trenger.
    speakText(active.text);
    return () => cancelSpeech();
  }, [current, readAloud, finished, steps]);

  // Gå automatisk videre i det øyeblikket ALT som skal finnes frem er krysset av (kun én gang).
  useEffect(() => {
    if (didAutoAdvance.current) return;
    if (step?.kind !== "gather_ingredients") return;
    if (totalGather === 0 || gathered.size < totalGather) return;
    didAutoAdvance.current = true;
    const id = window.setTimeout(() => goNext(), 500);
    return () => window.clearTimeout(id);
  }, [gathered, step, totalGather, goNext]);

  // Vis avslutnings-hilsenen i 4 sekunder, og gå så tilbake til oppskriftene. Nullstill lagret framdrift.
  useEffect(() => {
    if (!finished) return;
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignorer.
    }
    const id = window.setTimeout(() => router.push("/recipes"), 4000);
    return () => window.clearTimeout(id);
  }, [finished, router, storageKey]);

  const toggleGathered = useCallback((position: number) => {
    setGathered((prev) => {
      const next = new Set(prev);
      if (next.has(position)) next.delete(position);
      else next.add(position);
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
      <div className="flex min-h-[60vh] items-center justify-center">
        <p className="max-w-xl text-center text-2xl font-medium leading-relaxed text-gray-900">{BLESSING}</p>
      </div>
    );
  }

  if (step === undefined) {
    return <p className="text-gray-600">Ingen steg å vise.</p>;
  }

  const isLast = current === lastIndex;
  const progress = Math.round(((current + 1) / steps.length) * 100);
  const runningTimer = timers.find((timer) => !timer.done);

  return (
    <div className="space-y-4 pb-28">
      <header className="space-y-2">
        <Link href="/recipes" className="text-sm text-gray-500 hover:text-gray-800">
          ← Avslutt veiledning
        </Link>
        <h1 className="text-2xl font-bold">{recipeTitle}</h1>
        <p className="text-sm text-gray-500">
          Steg {current + 1} av {steps.length}
        </p>
        <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${progress}%` }} />
        </div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-gray-400">Tips: piltaster, mellomrom (neste) eller backspace (forrige).</p>
          <div className="flex flex-none items-center gap-2">
            {current > 0 || completed.size > 0 || gathered.size > 0 ? (
              <button
                type="button"
                onClick={resetProgress}
                className="rounded-lg border border-gray-300 px-3 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50"
              >
                Start på nytt
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setReadAloud((on) => !on)}
              aria-pressed={readAloud}
              className={`rounded-lg border px-3 py-1 text-xs font-medium transition ${
                readAloud
                  ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                  : "border-gray-300 text-gray-600 hover:bg-gray-50"
              }`}
            >
              🔊 Les opp: {readAloud ? "på" : "av"}
            </button>
          </div>
        </div>
      </header>

      {current > 0 ? (
        <button
          type="button"
          onClick={goPrev}
          className="w-full rounded-xl border border-gray-200 bg-white px-4 py-2 text-left hover:border-gray-300"
        >
          <span className="text-xs font-medium text-gray-400">
            ↑ Forrige{completed.has(current - 1) ? " · ✓ fullført" : ""}
          </span>
          <span className="block truncate text-sm text-gray-600">{stepPreview(steps[current - 1])}</span>
        </button>
      ) : null}

      <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="inline-block rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800">
            {KIND_LABELS_NB[step.kind]}
          </span>
          {completed.has(current) ? (
            <span className="text-xs font-medium text-emerald-600">✓ Fullført</span>
          ) : null}
        </div>

        {step.kind === "gather_ingredients" && gatherGroups.length > 0 ? (
          <div className="space-y-4">
            <p className="text-xl leading-relaxed text-gray-900">Finn frem følgende – kryss av etter hvert:</p>
            {gatherGroups.map((group) => (
              <div key={group.categoryLabel} className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {group.categoryLabel}
                </h3>
                <ul className="space-y-1.5">
                  {group.items.map((item) => {
                    const checked = gathered.has(item.position);
                    return (
                      <li key={item.position}>
                        <button
                          type="button"
                          onClick={() => toggleGathered(item.position)}
                          aria-pressed={checked}
                          className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition ${
                            checked
                              ? "border-gray-200 bg-gray-50 opacity-50"
                              : "border-gray-300 bg-white hover:border-emerald-400"
                          }`}
                        >
                          <span
                            className={`flex h-5 w-5 flex-none items-center justify-center rounded border text-xs ${
                              checked
                                ? "border-emerald-500 bg-emerald-500 text-white"
                                : "border-gray-400 text-transparent"
                            }`}
                          >
                            ✓
                          </span>
                          <span className={`text-gray-900 ${checked ? "line-through" : ""}`}>
                            <span className="font-medium">{item.quantity}</span> {lowerFirst(item.name)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xl leading-relaxed text-gray-900">{step.text}</p>
        )}

        {step.equipment.length > 0 ? (
          <p className="text-sm text-gray-600">Utstyr: {step.equipment.join(", ")}</p>
        ) : null}
        {step.sensoryCue ? (
          <p className="text-sm italic text-gray-600">Tegn på at det er klart: {step.sensoryCue}</p>
        ) : null}

        {step.timer ? (
          runningTimer ? (
            <button
              type="button"
              disabled
              className="cursor-not-allowed rounded-lg bg-gray-200 px-4 py-2 text-sm font-medium text-gray-500"
            >
              Vent til forrige timer er ferdig om {formatClock(runningTimer.remaining)}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => startTimer(step)}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
            >
              Start timer ({formatClock(step.timer.durationSeconds)})
            </button>
          )
        ) : null}
      </section>

      {isLast ? (
        <button
          type="button"
          onClick={() => setFinished(true)}
          className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-center text-sm font-medium text-white hover:bg-emerald-700"
        >
          Ferdig 🎉
        </button>
      ) : (
        <button
          type="button"
          onClick={goNext}
          className="w-full rounded-xl bg-gray-900 px-4 py-2 text-left text-white hover:bg-gray-700"
        >
          <span className="text-xs font-medium text-gray-300">↓ Neste</span>
          <span className="block truncate text-sm">{stepPreview(steps[current + 1])}</span>
        </button>
      )}

      {timers.length > 0 ? (
        <div className="fixed inset-x-0 bottom-0 border-t border-gray-200 bg-white/95 p-3 backdrop-blur">
          <div className="mx-auto flex max-w-3xl flex-wrap gap-2">
            {timers.map((timer) => (
              <div
                key={timer.key}
                className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${
                  timer.done
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : "border-emerald-200 bg-emerald-50 text-emerald-900"
                }`}
              >
                <span className="font-medium">{timer.label}</span>
                <span className="tabular-nums">{timer.done ? "Ferdig!" : formatClock(timer.remaining)}</span>
                <button
                  type="button"
                  onClick={() => dismissTimer(timer.key)}
                  className="text-gray-400 hover:text-gray-700"
                  aria-label="Lukk timer"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
