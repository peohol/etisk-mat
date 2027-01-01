import { waitAdvice, type RecipeStep } from "@etisk-mat/domain";
import { isPaused, secondsLeft, type CookingTimer } from "./timers";

/** Et steg kokken er innom utenfor tur: et forslag mens noe venter, eller steget en timer hører til. */
export interface Visit {
  /** Plassen kokken kom fra, og går tilbake til. */
  from: number;
  suggested: boolean;
}

/** Den nye turen innom, eller `null` når steget er plassen kokken alt har. Flere på rad fører til den samme plassen. */
export function visitTo(
  index: number,
  current: number,
  visit: Visit | null,
  suggested: boolean,
): Visit | null {
  const from = visit?.from ?? current;
  return index === from ? null : { from, suggested };
}

/** Første steg fra og med `index` som ikke alt er gjort på forhånd. Kan være forbi det siste. */
export function firstUndone(index: number, doneAhead: ReadonlySet<number>): number {
  let next = index;
  while (doneAhead.has(next)) next += 1;
  return next;
}

export type NextStepAdvice =
  /** Neste steg kan gjøres mens timeren går. */
  | { kind: "continue" }
  /**
   * Neste steg må vente på en timer. `waitingFor` er navnet på den når flere går. `suggestion` er plassen til et steg som
   * kan gjøres imens.
   */
  | { kind: "wait"; waitingFor?: string; suggestion?: number };

/** Det som er å si om neste steg mens noe venter, eller `undefined` når kokken bare går videre som vanlig. */
export function nextStepAdvice(
  steps: readonly RecipeStep[],
  {
    nextIndex,
    completed,
    timers,
    now,
  }: {
    nextIndex: number;
    completed: ReadonlySet<number>;
    timers: readonly CookingTimer[];
    now: number;
  },
): NextStepAdvice | undefined {
  const next = steps[nextIndex];
  const running = timers.filter((timer) => !timer.done);
  if (next === undefined || running.length === 0) return undefined;
  const advice = waitAdvice(steps, {
    nextStepId: next.id,
    // Steget kokken står på, gjøres før det neste. Et steg som er passert, regnes som gjort, også når det ble bladd forbi.
    doneStepIds: new Set(
      steps.filter((_, index) => index < nextIndex || completed.has(index)).map(({ id }) => id),
    ),
    running: running.map((timer) => ({
      stepId: timer.stepId,
      secondsLeft: isPaused(timer) ? undefined : secondsLeft(timer, now),
      totalSeconds: timer.totalSeconds,
    })),
  });
  if (advice?.kind !== "wait") return advice && { kind: "continue" };
  const { waitingFor, suggestion } = advice;
  return {
    kind: "wait",
    ...(running.length > 1
      ? { waitingFor: running.find(({ stepId }) => stepId === waitingFor)!.label }
      : {}),
    ...(suggestion ? { suggestion: steps.findIndex(({ id }) => id === suggestion.id) } : {}),
  };
}
