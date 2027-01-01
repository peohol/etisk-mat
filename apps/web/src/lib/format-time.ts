import {
  CUISINES,
  DIFFICULTY_LEVELS,
  recipeMinutes,
  type MinuteRange,
  type RecipeMenuFacts,
} from "@etisk-mat/domain";

/* Visning av tid, vanskelighet, kjøkken og rester. Anslag er alltid merket, og rundes av utover, så spennet aldri ser
   sikrere ut enn det er. Rene funksjoner. */

export interface TimeInfo {
  /** Kildens samlede tid. */
  totalTimeMinutes?: number | undefined;
  /** Kontrollerte anslag. Mangler til de er godkjent. */
  menuFacts?: RecipeMenuFacts | undefined;
}

const STEP = 5;
/** Fra og med så lang tid vises timer i halve, ikke minutter. */
const HOURS_FROM = 90;

const hours = (minutes: number) => String(minutes / 60).replace(".", ",");
const hourWord = (minutes: number) => (minutes === 60 ? "time" : "timer");

/** «45 min» eller «12 timer», til nærmeste halve time når det er lenge. */
function duration(minutes: number): string {
  if (minutes < HOURS_FROM) return minutes === 60 ? "1 time" : `${minutes} min`;
  const rounded = Math.round(minutes / 30) * 30;
  return `${hours(rounded)} ${hourWord(rounded)}`;
}

/** «20–35 min», «3–4,5 timer» eller «20 min–2 timer». */
export function roundedRange({ low, high }: MinuteRange): string {
  const inHours = (minutes: number) => high >= HOURS_FROM && minutes >= 60;
  const show = (minutes: number) => (inHours(minutes) ? hours(minutes) : String(minutes));
  const unit = (minutes: number) => (inHours(minutes) ? hourWord(minutes) : "min");
  const stepOf = (minutes: number) => (inHours(minutes) ? 30 : STEP);
  const from = Math.max(STEP, Math.floor(low / stepOf(low)) * stepOf(low));
  const to = Math.ceil(high / stepOf(high)) * stepOf(high);
  if (from === to) return `${show(to)} ${unit(to)}`;
  return inHours(from) === inHours(to)
    ? `${show(from)}–${show(to)} ${unit(to)}`
    : `${show(from)} ${unit(from)}–${show(to)} ${unit(to)}`;
}

/** Tiden på kort og øverst i oppskriften, eller `null` når den er ukjent. Lang forberedelse nevnes alltid. */
export function timeLabel({ totalTimeMinutes, menuFacts }: TimeInfo): string | null {
  const minutes = recipeMinutes({ totalTimeMinutes, time: menuFacts?.time });
  if (!minutes) return null;
  if (!minutes.estimated) return `${minutes.total.high} min`;
  const advance = minutes.advance > 0 ? ` + ${duration(minutes.advance)} i forveien` : "";
  return `${roundedRange(minutes.total)}${advance} (anslått)`;
}

export const difficultyLabel = ({ menuFacts }: TimeInfo): string | null =>
  DIFFICULTY_LEVELS.find(({ id }) => id === menuFacts?.difficulty?.level)?.label ?? null;

const UNKNOWN = "Ukjent";

function timeText({ totalTimeMinutes, menuFacts }: TimeInfo): string {
  const time = menuFacts?.time;
  const source = totalTimeMinutes === undefined ? "" : `Kilden oppgir ${totalTimeMinutes} min.`;
  if (!time) return source || UNKNOWN;
  const advance =
    time.advanceMinutes > 0
      ? ` I tillegg ${duration(time.advanceMinutes)} i forveien, uten tilsyn.`
      : "";
  return `${roundedRange(time.totalMinutes)} i alt (anslått). Du er opptatt i ${roundedRange(time.activeMinutes)}.${advance}${source ? ` ${source}` : ""}`;
}

function leftoverText({ suitable, freezable }: RecipeMenuFacts["leftover"]): string {
  const freezing = freezable === null ? "" : freezable ? " Kan fryses." : " Bør ikke fryses.";
  if (suitable === null) return `${UNKNOWN}.${freezing}`.replace(/\.$/, "");
  return `${suitable ? "Egner seg som rest." : "Best nylaget."}${freezing}`;
}

/** Opplysningene under oppskriften. Tom til retten er vurdert; det som da mangler, står som ukjent. */
export function planningFacts(info: TimeInfo): { label: string; text: string }[] {
  const { menuFacts } = info;
  if (!menuFacts) return [];
  const { difficulty, cuisine, leftover } = menuFacts;
  const level = difficultyLabel(info);
  return [
    { label: "Tid", text: timeText(info) },
    {
      label: "Vanskelighet",
      text: level && difficulty ? `${level}. ${difficulty.reason}` : UNKNOWN,
    },
    { label: "Rester", text: leftoverText(leftover) },
    ...(cuisine
      ? [{ label: "Kjøkken", text: CUISINES.find(({ id }) => id === cuisine)!.label }]
      : []),
  ];
}
