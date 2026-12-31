/**
 * Timerne i matlagingsmodusen. Flere kan gå samtidig, for risen og gryten har hver sin tid. De regnes ut fra
 * klokkeslettet de er ferdige, så de er riktige også når telefonen har sovet eller siden er lastet på nytt.
 */
export interface CookingTimer {
  key: string;
  /** Steget timeren hører til, så kokken kan gå rett dit. */
  stepId: string;
  label: string;
  /** Når den er ferdig (millisekunder). */
  endsAt: number;
  /** Den er ferdig, og kokken har fått beskjed. */
  done: boolean;
}

/** En timer som ble ferdig for så lenge siden, hører til en matlaging som er over. */
const FORGET_AFTER_MS = 2 * 60 * 60 * 1000;

export const secondsLeft = ({ endsAt }: CookingTimer, now: number): number =>
  Math.max(0, Math.ceil((endsAt - now) / 1000));

/** Timerne med de som nettopp ble ferdige, merket. Samme liste når ingen ble det. */
export function withFinished(
  timers: readonly CookingTimer[],
  now: number,
): readonly CookingTimer[] {
  return timers.some((timer) => !timer.done && timer.endsAt <= now)
    ? timers.map((timer) => (timer.endsAt <= now ? { ...timer, done: true } : timer))
    : timers;
}

/** Ble en timer som gikk, ferdig? Det gjelder også når en annen fane så det først. */
export const hasNewlyFinished = (
  before: readonly CookingTimer[],
  after: readonly CookingTimer[],
): boolean =>
  after.some(({ key, done }) => done && before.some((timer) => timer.key === key && !timer.done));

/** Den som er ferdig først, står først. */
export const byEnd = (timers: readonly CookingTimer[]): CookingTimer[] =>
  [...timers].sort((a, b) => a.endsAt - b.endsAt);

/** Timerne som var lagret, uten ugyldige og gamle. */
export function parseTimers(raw: string | null, now: number): CookingTimer[] {
  if (raw === null) return [];
  let saved: unknown;
  try {
    saved = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(saved)) return [];
  return saved.flatMap((value: Partial<CookingTimer> | null) => {
    const { key, stepId, label, endsAt, done } = value ?? {};
    return typeof key === "string" &&
      typeof stepId === "string" &&
      typeof label === "string" &&
      typeof endsAt === "number" &&
      now - endsAt < FORGET_AFTER_MS
      ? [{ key, stepId, label, endsAt, done: done === true }]
      : [];
  });
}

/** Minuttene kokken skrev inn, eller `undefined` når det ikke er en brukbar tid. */
export function enteredSeconds(minutes: string): number | undefined {
  const value = Number(minutes.replace(",", "."));
  return minutes.trim() !== "" && value > 0 && value <= 24 * 60
    ? Math.max(1, Math.round(value * 60))
    : undefined;
}

export function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${(seconds % 60).toString().padStart(2, "0")}`;
}
