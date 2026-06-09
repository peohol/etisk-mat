"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { RecipeStep, StepKind } from "@etisk-mat/domain";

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

export function CookingMode({
  recipeTitle,
  steps,
  gatherGroups,
}: {
  recipeTitle: string;
  steps: RecipeStep[];
  gatherGroups: GatherGroup[];
}) {
  const [current, setCurrent] = useState(0);
  const [timers, setTimers] = useState<ActiveTimer[]>([]);
  const [gathered, setGathered] = useState<ReadonlySet<number>>(new Set());
  const counter = useRef(0);

  const toggleGathered = useCallback((position: number) => {
    setGathered((prev) => {
      const next = new Set(prev);
      if (next.has(position)) next.delete(position);
      else next.add(position);
      return next;
    });
  }, []);

  // Oppdaterer nedtellingen hvert sekund ut fra VEGGKLOKKEN (absolutt slutt-tid), slik at en strupet
  // bakgrunnsfane (vanlig på mobil) tar igjen og markerer timeren som ferdig når tiden faktisk er ute.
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

  const startTimer = useCallback((step: RecipeStep) => {
    if (!step.timer) return;
    counter.current += 1;
    const { durationSeconds, label } = step.timer;
    setTimers((prev) => [
      ...prev,
      {
        key: `${step.id}-${counter.current}`,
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

  const step = steps[current];
  if (step === undefined) {
    return <p className="text-gray-600">Ingen steg å vise.</p>;
  }

  const isLast = current === steps.length - 1;
  const progress = Math.round(((current + 1) / steps.length) * 100);

  return (
    <div className="space-y-6 pb-28">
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
      </header>

      <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
        <span className="inline-block rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800">
          {KIND_LABELS_NB[step.kind]}
        </span>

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
                            <span className="font-medium">{item.quantity}</span> {item.name}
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
          <button
            type="button"
            onClick={() => startTimer(step)}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
          >
            Start timer ({formatClock(step.timer.durationSeconds)})
          </button>
        ) : null}
      </section>

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setCurrent((index) => Math.max(0, index - 1))}
          disabled={current === 0}
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-800 enabled:hover:bg-gray-50 disabled:opacity-40"
        >
          ← Forrige
        </button>
        {isLast ? (
          <Link
            href="/recipes"
            className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700"
          >
            Ferdig 🎉
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => setCurrent((index) => Math.min(steps.length - 1, index + 1))}
            className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700"
          >
            Neste →
          </button>
        )}
      </div>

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
