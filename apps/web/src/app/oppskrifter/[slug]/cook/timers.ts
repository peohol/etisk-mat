/**
 * Timerne i matlagingsmodusen. Flere kan gå samtidig, for risen og gryten har hver sin tid. De regnes ut fra
 * klokkeslettet de er ferdige, så de er riktige også når telefonen har sovet eller siden er lastet på nytt.
 */
export interface CookingTimer {
  key: string;
  /** Steget timeren hører til, så kokken kan gå rett dit. */
  stepId: string;
  label: string;
  /** Når den er ferdig (millisekunder). Står den på pause, er det klokkeslettet den hadde da. */
  endsAt: number;
  /** Tiden som var igjen da den ble satt på pause. Utelatt når den går. */
  pausedMs?: number;
  /** Den er ferdig, og kokken har fått beskjed. */
  done: boolean;
}

/** En timer som ble ferdig for så lenge siden, hører til en matlaging som er over. */
const FORGET_AFTER_MS = 2 * 60 * 60 * 1000;

const msLeft = ({ endsAt, pausedMs }: CookingTimer, now: number): number =>
  Math.max(0, pausedMs ?? endsAt - now);

export const secondsLeft = (timer: CookingTimer, now: number): number =>
  Math.ceil(msLeft(timer, now) / 1000);

export const isPaused = ({ done, pausedMs }: CookingTimer): boolean =>
  !done && pausedMs !== undefined;

const isDue = (timer: CookingTimer, now: number): boolean =>
  !timer.done && !isPaused(timer) && timer.endsAt <= now;

const withTimeLeft = ({ pausedMs, ...timer }: CookingTimer, ms: number, now: number) => ({
  ...timer,
  endsAt: now + ms,
  ...(pausedMs === undefined ? {} : { pausedMs: ms }),
});

/** Setter timeren på pause, eller lar den gå videre med tiden som var igjen. */
export function togglePause(timer: CookingTimer, now: number): CookingTimer {
  if (timer.done) return timer;
  const { pausedMs, ...rest } = timer;
  return pausedMs === undefined
    ? { ...rest, pausedMs: msLeft(timer, now) }
    : { ...rest, endsAt: now + pausedMs };
}

/** Kan timeren gjøres så mye kortere og fortsatt gå? */
export const canShorten = (timer: CookingTimer, seconds: number, now: number): boolean =>
  !timer.done && msLeft(timer, now) > seconds * 1000;

/** Legger til eller trekker fra tid. En ferdig timer går videre med tiden som legges til. */
export function adjust(timer: CookingTimer, seconds: number, now: number): CookingTimer {
  if (seconds < 0 && !canShorten(timer, -seconds, now)) return timer;
  return { ...withTimeLeft(timer, msLeft(timer, now) + seconds * 1000, now), done: false };
}

/** Timerne med de som nettopp ble ferdige, merket. Samme liste når ingen ble det. */
export function withFinished(
  timers: readonly CookingTimer[],
  now: number,
): readonly CookingTimer[] {
  return timers.some((timer) => isDue(timer, now))
    ? timers.map((timer) => (isDue(timer, now) ? { ...timer, done: true } : timer))
    : timers;
}

/** Ble en timer som gikk, ferdig? Det gjelder også når en annen fane så det først. */
export const hasNewlyFinished = (
  before: readonly CookingTimer[],
  after: readonly CookingTimer[],
): boolean =>
  after.some(({ key, done }) => done && before.some((timer) => timer.key === key && !timer.done));

/** Den som er ferdig først, står først. En som settes på pause, blir stående der den var, så den ikke flytter seg. */
export const byEnd = (timers: readonly CookingTimer[]): CookingTimer[] =>
  [...timers].sort((a, b) => a.endsAt - b.endsAt);

/** «Ferdig!», eller hvor lenge siden det var når kokken ikke var ved telefonen. */
export function finishedText({ endsAt }: CookingTimer, now: number): string {
  const minutes = Math.floor((now - endsAt) / 60_000);
  return minutes < 1 ? "Ferdig!" : `Ferdig for ${minutes} min siden`;
}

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
    const { key, stepId, label, endsAt, done, pausedMs } = value ?? {};
    return typeof key === "string" &&
      typeof stepId === "string" &&
      typeof label === "string" &&
      typeof endsAt === "number" &&
      now - endsAt < FORGET_AFTER_MS
      ? [
          {
            key,
            stepId,
            label,
            endsAt,
            done: done === true,
            ...(typeof pausedMs === "number" ? { pausedMs } : {}),
          },
        ]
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

const twoDigits = (value: number): string => value.toString().padStart(2, "0");

/** «18:00», og «6:00:00» når det er en time eller mer, så bløtlegging over natten ikke vises som 720 minutter. */
export function formatClock(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = twoDigits(seconds % 60);
  return hours > 0 ? `${hours}:${twoDigits(minutes)}:${rest}` : `${minutes}:${rest}`;
}
