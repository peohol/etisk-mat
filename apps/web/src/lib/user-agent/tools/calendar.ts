import { z } from "zod";
import {
  CalendarChange,
  DEFAULT_MEAL,
  Id,
  IsoDate,
  Uuid,
  addDays,
  calendarChangeProblems,
  datesFrom,
  usableLeftovers,
  type CalendarChangeProblem,
  type PlannedDish,
} from "@etisk-mat/domain";
import { exclusionsOf, isRecipeExcluded } from "@/lib/exclusions";
import { describeChanges } from "@/lib/meal-calendar/agent-changes";
import { formatDay, relativeDay } from "@/lib/meal-calendar/dates";
import { ProposalRequest } from "@/lib/menu-proposal/request";
import { MAX_PROPOSED_DAYS, MenuWishes } from "@/lib/menu-proposal/wishes";
import { resolveSiteUrl } from "@/lib/site-url";
import { profileOf, type MenuData } from "../menu-data";
import { recipeUrl } from "../present";
import { ToolInputError, calendarTool, unlessRefused } from "../tool";

/* Verktøyene for kalenderen. Reglene er de samme som når brukeren gjør det selv i appen. */

const DAYS_SHOWN = 14;
const MAX_DAYS_SHOWN = 62;
/** Så langt frem og tilbake det kan ligge noe en endring må ta hensyn til. */
const DAYS_BEHIND = 31;
const DAYS_AHEAD = 366;

const calendarUrl = () => `${resolveSiteUrl()}/kalender`;

const titleIn =
  ({ recipeById }: MenuData) =>
  (recipeId: string): string =>
    recipeById.get(recipeId)?.title ?? "en rett som ikke er tilgjengelig lenger";

function statusOf(dish: PlannedDish, today: IsoDate) {
  if (dish.leftoversOf) return dish.leftoversOf.eaten ? "rester, spist" : "rester";
  if (!dish.cooked) return "planlagt";
  const left = usableLeftovers(dish, today);
  return left > 0 ? `laget, ${left} porsjoner rester som ikke er lagt på noen dag` : "laget";
}

const getCalendarTool = calendarTool({
  name: "get_calendar",
  title: "Se kalenderen",
  description:
    "Det brukeren har planlagt og laget, dag for dag. Gå tilbake i tid for å se hva hen pleier å lage. Svaret har `version`, som change_calendar trenger.",
  input: z
    .object({
      from: IsoDate.optional().describe("Første dag. Uten: i dag."),
      days: z.number().int().min(1).max(MAX_DAYS_SHOWN).default(DAYS_SHOWN),
    })
    .strict(),
  async run(data, calendar, { from = calendar.today, days }) {
    const title = titleIn(data);
    const [dishes, settings, sides] = await Promise.all([
      calendar.between(from, addDays(from, days - 1)),
      calendar.settings(),
      calendar.sidesFor(profileOf(data)),
    ]);
    const onDay = new Map<IsoDate, PlannedDish[]>();
    for (const dish of dishes) onDay.set(dish.date, [...(onDay.get(dish.date) ?? []), dish]);
    return {
      today: calendar.today,
      version: calendar.version,
      days: datesFrom(from, days).map((date) => ({
        date,
        day: formatDay(date),
        dishes: (onDay.get(date) ?? []).map((dish) => {
          const view = data.recipeById.get(dish.recipeId);
          const additions = dish.cooked ? [] : (sides.sidesOf(dish)?.additions ?? []);
          const servings = dish.leftoversOf ? dish.portions.eating : dish.portions.servings;
          return {
            dishId: dish.id,
            recipeId: dish.recipeId,
            title: title(dish.recipeId),
            ...(view ? { url: recipeUrl(view) } : {}),
            status: statusOf(dish, calendar.today),
            ...(additions.length > 0 ? { servedWith: additions.map(({ label }) => label) } : {}),
            servings: servings ?? view?.servings ?? "ukjent",
            ...(dish.locked ? { locked: true } : {}),
          };
        }),
      })),
      ...(settings.blockedRecipeIds.length > 0
        ? {
            neverSuggest: settings.blockedRecipeIds.map((id) => ({
              recipeId: id,
              title: title(id),
            })),
          }
        : {}),
      url: calendarUrl(),
    };
  },
});

const ProposalInput = z
  .object({
    dates: z.array(IsoDate).min(1).max(MAX_PROPOSED_DAYS).describe("Dager uten middag."),
    wishes: MenuWishes.default({}).describe(
      "maxMinutes er samlet tid. vegetarian og fish er «minst så mange middager». maxPrice er kroner per person i snitt. Det brukeren unngår, hentes fra profilen.",
    ),
    keep: z
      .array(z.object({ date: IsoDate, recipeId: Id }).strict())
      .max(MAX_PROPOSED_DAYS)
      .default([])
      .describe("Middager fra forrige forslag som skal stå når andre dager byttes."),
    declined: z.array(Id).max(200).default([]).describe("Oppskrifter brukeren har takket nei til."),
  })
  .strict();

const proposeDinnersTool = calendarTool({
  name: "propose_dinners",
  title: "Foreslå middager",
  description:
    "Lager det samme menyforslaget som «Foreslå middager» i appen: hele måltider, variasjon, det brukeren nylig har hatt, og det hen unngår. Lagrer ingenting. Går det ikke opp, sier svaret hvilke lettelser som virker. Spør brukeren før du letter på et krav.",
  input: ProposalInput,
  async run(data, calendar, input) {
    const request = ProposalRequest.safeParse(input);
    if (!request.success)
      throw new ToolInputError(
        "Hver dag kan bare stå én gang, og `keep` må gjelde dager i `dates`.",
      );
    const closed = request.data.dates.filter((date) => date < calendar.today);
    if (closed.length > 0) throw new ToolInputError(`${closed.join(", ")} har vært.`);
    const proposal = await calendar.propose(request.data, profileOf(data));
    if (proposal === "switched_off") unlessRefused(proposal);
    if (proposal === "changed")
      throw new ToolInputError(
        "En av dagene har alt en middag, eller en rett i `keep` finnes ikke. Se kalenderen med get_calendar.",
      );
    if (typeof proposal === "string") return proposal;
    if (proposal.status === "ikke_avgjort")
      return { status: "ikke avgjort", note: "Prøv med færre dager eller færre ønsker." };
    if (proposal.status === "ingen")
      return {
        status: "ikke nok retter som passer",
        ...(proposal.uncertain.length > 0 ? { mayFitButUncertain: proposal.uncertain } : {}),
        workingAlternatives: proposal.eased,
      };
    return {
      status: "forslag, ikke lagret",
      version: calendar.version,
      dinners: proposal.dinners.map(
        ({ date, recipeId, slug, title, sides, timeLabel, priceLabel, leftover }) => ({
          date,
          day: formatDay(date),
          recipeId,
          title,
          url: recipeUrl({ slug }),
          ...(sides.length > 0 ? { servedWith: sides } : {}),
          totalTime: timeLabel ?? "ukjent",
          pricePerPerson: priceLabel ?? "ukjent",
          ...(leftover.length > 0 ? { usesLeftoverOf: leftover } : {}),
        }),
      ),
      pricePerPersonInTotal: proposal.priceLabel ?? "ukjent",
    };
  },
});

/** Endringene som ett flatt objekt, som noen klienter trenger. Innholdet valideres med `CalendarChange` etterpå. */
const FlatChange = z
  .object({
    do: z
      .enum(["add", "replace", "move", "remove", "lock"])
      .describe(
        "add(date, recipeId, servings?), replace(dishId, recipeId), move(dishId, date), remove(dishId), lock(dishId, locked).",
      ),
    dishId: Uuid.optional(),
    date: IsoDate.optional(),
    recipeId: Id.optional(),
    servings: z.number().int().min(1).max(50).optional(),
    locked: z.boolean().optional(),
  })
  .strict();

const changeInput = <T extends z.ZodTypeAny>(change: T) =>
  z
    .object({
      version: z.string().min(1).max(100).describe("Fra get_calendar eller propose_dinners."),
      changes: z
        .array(change)
        .min(1)
        .max(20)
        .describe("Utføres i rekkefølge, alle eller ingen. To retter bytter dag med to move."),
      allowSharedDays: z
        .boolean()
        .default(false)
        .describe("Bare når brukeren vil ha to middager samme dag."),
      ignoreProfile: z
        .boolean()
        .default(false)
        .describe("Bare når brukeren uttrykkelig vil ha en rett med noe hen ellers unngår."),
    })
    .strict();

function problemText(
  problem: CalendarChangeProblem,
  title: (recipeId: string) => string,
  today: IsoDate,
): string {
  const day = (date: IsoDate) => relativeDay(date, today);
  switch (problem.code) {
    case "unknown_dish":
      return `${problem.dishId} finnes ikke i kalenderen.`;
    case "day_not_open":
      return `${problem.date} er ikke mellom i dag og ett år frem.`;
    case "locked":
      return `«${title(problem.dish.recipeId)}» er låst. Lås den bare opp når brukeren ber om det.`;
    case "cooked":
      return `«${title(problem.dish.recipeId)}» er registrert som laget eller spist, så den kan ikke endres.`;
    case "leftovers":
      return `«${title(problem.dish.recipeId)}» ${day(problem.dish.date)} er rester. De kan bare flyttes eller tas bort.`;
    case "leftovers_too_far":
      return `Restene av «${title(problem.dish.recipeId)}» kan bare legges på de fire dagene etter at retten er laget.`;
    case "already_there":
      return `«${title(problem.recipeId)}» ligger der alt ${day(problem.date)}.`;
    case "day_taken":
      return `${day(problem.date)} får flere middager: ${problem.recipeIds.map((id) => `«${title(id)}»`).join(", ")}. Bytt eller flytt den som ligger der, eller bruk allowSharedDays.`;
  }
}

const changeCalendarTool = calendarTool({
  name: "change_calendar",
  title: "Endre kalenderen",
  description:
    "Lagrer i brukerens kalender: legger inn, bytter, flytter, tar bort eller låser middager. Bare når brukeren har bedt om det. Gjør alt eller ingenting, og svarer med hva som ble gjort og `changeId` til angring. Tilbehøret følger med retten.",
  input: changeInput(CalendarChange),
  advertised: changeInput(FlatChange),
  writes: true,
  async run(data, calendar, { version, changes, allowSharedDays, ignoreProfile }) {
    const { today } = calendar;
    const title = titleIn(data);
    const avoided = exclusionsOf(data.preferences);
    for (const change of changes) {
      if (!("recipeId" in change)) continue;
      const view = data.recipeById.get(change.recipeId);
      if (!view)
        throw new ToolInputError(
          `Ukjent oppskrift: ${change.recipeId}. Bruk id-ene fra search_recipes eller propose_dinners.`,
        );
      const ingredientIds = view.allIngredients.map(({ id }) => id);
      if (!ignoreProfile && isRecipeExcluded({ ...view, ingredientIds }, avoided))
        throw new ToolInputError(
          `«${view.title}» har eller kan ha noe brukeren unngår. Ingenting er endret.`,
        );
    }
    // Er bestillingen sendt før, har kalenderen et nytt merke, og databasen svarer det samme som sist.
    if (version === calendar.version) {
      const planned = await calendar.between(
        addDays(today, -DAYS_BEHIND),
        addDays(today, DAYS_AHEAD),
      );
      const problems = calendarChangeProblems(planned, changes, {
        meal: DEFAULT_MEAL,
        today,
        allowSharedDays,
      });
      if (problems.length > 0)
        throw new ToolInputError(
          `Ingenting er endret. ${problems.map((problem) => problemText(problem, title, today)).join(" ")}`,
        );
    }
    const done = unlessRefused(await calendar.change(version, changes));
    return {
      status: done.repeated ? "alt gjort, ikke gjort på nytt" : "lagret",
      done: describeChanges(done, title, today),
      changeId: done.id,
      undo: "Brukeren kan angre i kalenderen, eller be deg om det (undo_calendar_change).",
      version: done.version,
      url: calendarUrl(),
    };
  },
});

const undoCalendarChangeTool = calendarTool({
  name: "undo_calendar_change",
  title: "Angre en endring",
  description:
    "Legger kalenderen tilbake slik den var før en endring du gjorde. Går ikke hvis brukeren har endret noe av det samme siden.",
  input: z.object({ changeId: Uuid }).strict(),
  writes: true,
  async run(_data, calendar, { changeId }) {
    const undone = await calendar.undo(changeId);
    if (undone === "changed" || undone === "fixed")
      throw new ToolInputError(
        "Noe av det du endret, er endret, låst eller laget siden, så ingenting er angret. Se kalenderen med get_calendar, og spør brukeren.",
      );
    const { version } = unlessRefused(undone);
    return { status: "angret", version, url: calendarUrl() };
  },
});

export const calendarTools = [
  getCalendarTool,
  proposeDinnersTool,
  changeCalendarTool,
  undoCalendarChangeTool,
];
