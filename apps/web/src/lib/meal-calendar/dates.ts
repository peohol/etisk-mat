import { addDays, type IsoDate } from "@etisk-mat/domain";

/* Datoene i måltidskalenderen. En dato er en kalenderdag uten klokkeslett, så den formateres alltid i UTC. */

/** Så mange dager man kan velge mellom på oppskriftssiden. */
export const PLANNING_DAYS = 14;

/** Så langt tilbake vi leter etter retter det kan være rester av. En rett kan være laget senere enn den var planlagt. */
export const LEFTOVER_LOOKBACK_DAYS = 14;

const DAY = new Intl.DateTimeFormat("nb-NO", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

/** «mandag 28. desember» */
export const formatDay = (date: IsoDate): string => DAY.format(new Date(`${date}T00:00:00Z`));

/** «i dag», «i morgen» eller «i går», ellers datoen. */
export function relativeDay(date: IsoDate, today: IsoDate): string {
  if (date === today) return "i dag";
  if (date === addDays(today, 1)) return "i morgen";
  if (date === addDays(today, -1)) return "i går";
  return formatDay(date);
}

/** Dagens dato i Norge, uansett hvor serveren står. */
export const todayInNorway = (now = new Date()): IsoDate =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo" }).format(now);
