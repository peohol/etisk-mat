"use server";

import { revalidatePath } from "next/cache";
import {
  assumedCookingDate,
  canHaveCookedOn,
  canMoveTo,
  canPlanOn,
  ChosenSides,
  cookingDay,
  DEFAULT_MEAL,
  DishFeedback,
  DishMoves,
  MovedDishes,
  IsoDate,
  isUuid,
  holdsUntil,
  leftoverDays,
  movesWhenCooked,
  PlannedDish,
  Portions,
  portionsAddUp,
  reversedMoves,
  SeenDish,
  SeenPortions,
  seenPortions,
  usableLeftovers,
  Uuid,
  type DishMove,
  type SavedFeedback,
} from "@etisk-mat/domain";
import { loadPreferences } from "@/app/konto/preferences-actions";
import { undoAgentChange } from "@/lib/meal-calendar/agent-change-store";
import { todayInNorway } from "@/lib/meal-calendar/dates";
import { loadPlannedSides, mealCalendar } from "@/lib/meal-calendar/server";
import { recipeSnapshot } from "@/lib/meal-calendar/snapshot";
import {
  saveRecipeSnapshot,
  type ChangeOutcome,
  type LeftoverUse,
  type MealCalendarStore,
} from "@/lib/meal-calendar/store";
import { publishedRecipeViews } from "@/lib/recipe-data";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** Tomt når det gikk bra. */
export interface CalendarResult {
  error?: string;
}

/** Når det gikk bra: registreringen, så akkurat den kan angres. */
export interface CookedResult extends CalendarResult {
  cookedId?: string;
  /** Det som er registrert som laget og spist, så brukeren kan rette det. */
  portions?: SeenPortions;
  /** Notatet som alt er lagret for matlagingen. */
  feedback?: SavedFeedback | null;
  /** Satt når retten var planlagt senere og ble flyttet til dagen den ble laget. */
  moved?: MovedWhenCooked;
}

/** Når det gikk bra: registreringen av restene, så den kan angres. */
export interface LeftoverResult extends CalendarResult {
  useId?: string;
}

export interface FeedbackResult extends CalendarResult {
  /** Notatet som er lagret nå. Null når det er tømt. */
  version?: string | null;
}

export interface MovedWhenCooked {
  moves: DishMove[];
  /** Retten som lå der, og dagen den ligger på nå. */
  swappedWith?: { title: string; date: IsoDate };
}

const UNAVAILABLE = "Kalenderen er ikke tilgjengelig. Last siden på nytt og prøv igjen.";
const INVALID = "Noe stemte ikke. Last siden på nytt og prøv igjen.";
const FAILED = "Det ble ikke lagret. Prøv igjen.";
const RECIPE_GONE = "Oppskriften er ikke tilgjengelig lenger.";
const OUTCOME_ERRORS: Readonly<Record<ChangeOutcome, string | null>> = {
  done: null,
  changed: "Kalenderen er endret i mellomtiden. Se over dagene og prøv igjen.",
  taken: "Den samme retten ligger der alt.",
  fixed: "Retten er låst eller alt laget, så den kan ikke endres.",
};
const LEFTOVERS_TOO_FAR = "Restene kan bare legges på de fire dagene etter at retten er laget.";
const LEFTOVERS_TAKEN =
  "Retten ligger alt på en av dagene, eller du har spist rester av den da. Velg en annen dag.";
const NOT_COOKED = "Merk først retten som laget. Da kan restene registreres.";
const FEEDBACK_CHANGED =
  "Notatet er endret på en annen enhet, eller matlagingen er angret. Åpne det på nytt fra kalenderen.";
const DISH_REPLACED = "Retten er byttet ut i kalenderen, så den ble ikke registrert.";
const SIDES_CHANGED =
  "Tilbehøret er endret i kalenderen, så retten ble ikke registrert. Last siden på nytt og prøv igjen.";
const AGENT_CHANGE_KEPT =
  "Noe av dette er endret, låst eller laget siden, så ingenting ble angret. Endre dagene hver for seg.";
const DISH_GONE = "Retten er tatt bort fra kalenderen, så den ble ikke registrert.";

function toResult(outcome: ChangeOutcome): CalendarResult {
  const error = OUTCOME_ERRORS[outcome];
  return error ? { error } : {};
}

/** Felles for alle endringer: riktig bruker, forståelige feil og oppdaterte sider. */
async function change<Result extends CalendarResult>(
  action: (calendar: MealCalendarStore) => Promise<Result>,
): Promise<Result | CalendarResult> {
  try {
    const calendar = await mealCalendar();
    if (!calendar) return { error: UNAVAILABLE };
    const result = await action(calendar);
    // Også når det ikke gikk: da er det siden som er utdatert.
    revalidatePath("/");
    revalidatePath("/kalender");
    return result;
  } catch (error) {
    console.error("Endring i kalenderen feilet:", error);
    return { error: FAILED };
  }
}

/** `servings` er med når brukeren har valgt et annet antall porsjoner enn oppskriften oppgir. */
export async function planDish(
  slug: string,
  date: string,
  servings?: number,
): Promise<CalendarResult> {
  const day = IsoDate.safeParse(date);
  const chosen = Portions.shape.servings.safeParse(servings ?? null);
  if (!day.success || !chosen.success) return { error: INVALID };
  return change(async (calendar) => {
    if (!canPlanOn(day.data, todayInNorway())) {
      return { error: "Velg en dag fra i dag og fremover." };
    }
    // Oppskriften slås opp blant dem brukeren kan se, så ingen andre id-er havner i kalenderen.
    const recipe = (await loadVisibleRecipeViews()).find((view) => view.slug === slug);
    if (!recipe) return { error: RECIPE_GONE };
    await calendar.add({ date: day.data, meal: DEFAULT_MEAL, recipeId: recipe.id, servings });
    return {};
  });
}

export async function removeDish(input: SeenDish): Promise<CalendarResult> {
  const seen = SeenDish.safeParse(input);
  if (!seen.success) return { error: INVALID };
  return change(async (calendar) => {
    const outcome = await calendar.remove(seen.data);
    return outcome === "cooked"
      ? { error: "Retten er registrert som laget. Angre det først hvis du vil fjerne den." }
      : toResult(outcome);
  });
}

/** Flytter én rett, eller lar to bytte dag. */
export async function moveDishes(input: DishMove[]): Promise<CalendarResult> {
  const moves = DishMoves.safeParse(input);
  const today = todayInNorway();
  if (!moves.success || !moves.data.every(({ to }) => canMoveTo(to, today))) {
    return { error: INVALID };
  }
  return change(async (calendar) => {
    const [move, ...others] = moves.data;
    const dish = others.length === 0 && move ? await calendar.find(move.id) : null;
    if (move && dish && !holdsUntil(dish, move.to)) {
      return { error: LEFTOVERS_TOO_FAR };
    }
    return toResult(await calendar.rearrange(moves.data));
  });
}

/** Bytter ut retten med en annen oppskrift samme dag. `sides` er med når et bytte angres. */
export async function replaceDish(
  input: SeenDish,
  toRecipeId: string,
  sides: PlannedDish["sides"] = null,
): Promise<CalendarResult> {
  const seen = SeenDish.safeParse(input);
  const chosen = ChosenSides.safeParse(sides);
  if (!seen.success || !chosen.success || !canPlanOn(seen.data.date, todayInNorway()))
    return { error: INVALID };
  return change(async (calendar) => {
    const recipe = (await loadVisibleRecipeViews()).find((view) => view.id === toRecipeId);
    if (!recipe) return { error: RECIPE_GONE };
    return toResult(await calendar.replace(seen.data, recipe.id, chosen.data));
  });
}

/** Velger tilbehøret til en rett som skal lages. `seenSides` er det brukeren så, og null er standarden. */
export async function setDishSides(
  input: SeenDish,
  seenSides: PlannedDish["sides"],
  sides: PlannedDish["sides"],
): Promise<CalendarResult> {
  const seen = SeenDish.safeParse(input);
  const chosen = ChosenSides.safeParse(sides);
  const before = PlannedDish.shape.sides.safeParse(seenSides);
  if (!seen.success || !chosen.success || !before.success) return { error: INVALID };
  return change(async (calendar) =>
    toResult(await calendar.setSides(seen.data, before.data, chosen.data)),
  );
}

export async function lockDish(input: SeenDish, locked: boolean): Promise<CalendarResult> {
  const seen = SeenDish.safeParse(input);
  if (!seen.success || typeof locked !== "boolean") return { error: INVALID };
  return change(async (calendar) => toResult(await calendar.setLocked(seen.data, locked)));
}

/** Flytter en rett som lages før den var planlagt. Går det ikke, blir den liggende, og registreres likevel. */
async function moveToCookingDay(
  calendar: MealCalendarStore,
  dish: PlannedDish,
  cookedOn: IsoDate,
): Promise<MovedWhenCooked | undefined> {
  if (dish.date <= cookedOn) return undefined;
  const ofTheDay = await calendar.between(cookedOn, cookedOn);
  const moves = movesWhenCooked(dish, cookedOn, ofTheDay);
  if (moves.length === 0 || (await calendar.rearrange(moves)) !== "done") return undefined;
  const other = ofTheDay.find(({ id }) => id !== dish.id && moves.some((move) => move.id === id));
  const title =
    other && (await publishedRecipeViews()).find((view) => view.id === other.recipeId)?.title;
  return { moves, ...(title ? { swappedWith: { title, date: dish.date } } : {}) };
}

const registered = (
  dish: PlannedDish,
  { id, feedback }: NonNullable<PlannedDish["cooked"]>,
): CookedResult => ({ cookedId: id, portions: seenPortions(dish), feedback });

/** `recipeId` er oppskriften brukeren lagde. Er retten byttet ut imens, registreres den ikke. */
export async function markCooked(
  dishId: string,
  recipeId: string,
  cookedOn: string,
): Promise<CookedResult> {
  const day = IsoDate.safeParse(cookedOn);
  if (!isUuid(dishId) || !day.success || !canHaveCookedOn(day.data, todayInNorway())) {
    return { error: INVALID };
  }
  return change<CookedResult>(async (calendar) => {
    const dish = await calendar.find(dishId);
    if (!dish) return { error: DISH_GONE };
    if (dish.recipeId !== recipeId) return { error: DISH_REPLACED };
    if (dish.leftoversOf) return { error: INVALID };
    // Alt registrert, for eksempel fra en annen enhet: samme svar, og ingenting nytt lagres.
    if (dish.cooked) return registered(dish, dish.cooked);
    const recipe = (await publishedRecipeViews()).find((view) => view.id === dish.recipeId);
    const admin = createSupabaseAdminClient();
    if (!recipe || !admin) return { error: RECIPE_GONE };
    // Vet vi ikke hva brukeren unngår, vet vi heller ikke hvilket tilbehør retten hadde. Da registreres ingenting.
    const preferences = await loadPreferences();
    if (!preferences) return { error: FAILED };
    const sides = await loadPlannedSides(preferences);
    const snapshot = recipeSnapshot(recipe, sides.mealOf(dish));
    await saveRecipeSnapshot(admin, snapshot);
    const moved = await moveToCookingDay(calendar, dish, day.data);
    if (!(await calendar.markCooked(dishId, day.data, snapshot.fingerprint))) {
      return { error: DISH_GONE };
    }
    // Leses på nytt, for ved samtidige trykk kan det være den andre registreringen som står.
    const saved = await calendar.find(dishId);
    if (!saved?.cooked) return { error: FAILED };
    // Etter registreringen kan verken retten eller tilbehøret endres, så her ser vi om det skjedde akkurat mens den ble lagret.
    const replaced = saved.recipeId !== recipeId;
    if (replaced || JSON.stringify(saved.sides) !== JSON.stringify(dish.sides)) {
      await calendar.undoCooked(saved.cooked.id);
      return { error: replaced ? DISH_REPLACED : SIDES_CHANGED };
    }
    return { ...registered(saved, saved.cooked), moved };
  });
}

/** `moved` er flyttingen som fulgte med registreringen. Er dagene endret siden, blir de som de er. */
export async function undoCooked(
  cookedId: string,
  moved: DishMove[] = [],
): Promise<CalendarResult> {
  const moves = MovedDishes.safeParse(moved);
  if (!isUuid(cookedId) || !moves.success) return { error: INVALID };
  return change(async (calendar) => {
    await calendar.undoCooked(cookedId);
    if (moves.data.length > 0) await calendar.rearrange(reversedMoves(moves.data));
    return {};
  });
}

/** Lagrer hvor mye som lages og spises, og hvilke dager restene skal spises. */
export async function setPortions(
  seenInput: SeenPortions,
  portionsInput: Portions,
): Promise<CalendarResult> {
  const seen = SeenPortions.safeParse(seenInput);
  const portions = Portions.safeParse(portionsInput);
  if (!seen.success || !portions.success) return { error: INVALID };
  return change(async (calendar) => {
    const dish = await calendar.find(seen.data.id);
    if (!dish) return toResult("changed");
    const used = dish.cooked?.used ?? 0;
    const known = new Set(seen.data.leftovers.map(({ date }) => date));
    const days = leftoverDays(cookingDay(dish));
    const { leftovers } = portions.data;
    if (
      dish.leftoversOf ||
      !portionsAddUp(portions.data, used) ||
      new Set(leftovers.map(({ date }) => date)).size < leftovers.length
    ) {
      return { error: INVALID };
    }
    // Dagene brukeren alt hadde valgt, kan bli stående.
    if (!leftovers.every(({ date }) => known.has(date) || days.includes(date))) {
      return { error: LEFTOVERS_TOO_FAR };
    }
    const outcome = await calendar.setPortions(seen.data, portions.data);
    return outcome === "taken" ? { error: LEFTOVERS_TAKEN } : toResult(outcome);
  });
}

async function saveUse(calendar: MealCalendarStore, use: LeftoverUse): Promise<LeftoverResult> {
  const { outcome, useId } = await calendar.useLeftovers(use);
  // Alt registrert, for eksempel fra en annen enhet.
  return outcome === "taken" ? {} : { ...toResult(outcome), useId };
}

/** Restene som lå på en dag, er spist. */
export async function eatPlannedLeftovers(input: SeenDish): Promise<LeftoverResult> {
  const seen = SeenDish.safeParse(input);
  const today = todayInNorway();
  if (!seen.success || !canHaveCookedOn(seen.data.date, today)) return { error: INVALID };
  return change<LeftoverResult>(async (calendar) => {
    const dish = await calendar.find(seen.data.id);
    if (!dish?.leftoversOf || dish.date !== seen.data.date) return toResult("changed");
    const { cooked, eaten } = dish.leftoversOf;
    if (eaten) return {};
    if (!cooked) return { error: NOT_COOKED };
    // Ble retten laget senere enn restene var lagt på, er de spist i dag.
    const on = dish.date < cooked.on ? today : assumedCookingDate(dish.date, today);
    const servings = dish.portions.eating ?? 0;
    return saveUse(calendar, { cookedId: cooked.id, dishId: dish.id, kind: "eaten", on, servings });
  });
}

/** Rester som ikke var lagt på noen dag, er spist i dag eller kastet. `seenLeft` er antallet brukeren så. */
export async function handleLeftovers(
  dishId: string,
  seenLeft: number,
  kind: LeftoverUse["kind"],
  servings: number,
): Promise<LeftoverResult> {
  if (
    !isUuid(dishId) ||
    !["eaten", "discarded"].includes(kind) ||
    !Number.isInteger(servings) ||
    servings < 1 ||
    servings > seenLeft
  ) {
    return { error: INVALID };
  }
  return change<LeftoverResult>(async (calendar) => {
    const today = todayInNorway();
    const dish = await calendar.find(dishId);
    if (!dish?.cooked || usableLeftovers(dish, today) !== seenLeft) return toResult("changed");
    return saveUse(calendar, { cookedId: dish.cooked.id, kind, on: today, servings });
  });
}

export async function undoLeftoverUse(useId: string): Promise<CalendarResult> {
  if (!isUuid(useId)) return { error: INVALID };
  return change(async (calendar) => {
    await calendar.undoLeftoverUse(useId);
    return {};
  });
}

/** Slår statistikken etter matlagingen på eller av. Det som alt er notert, blir liggende. */
export async function setCookingTracking(on: boolean): Promise<CalendarResult> {
  if (typeof on !== "boolean") return { error: INVALID };
  return change(async (calendar) => {
    await calendar.setTracking(on);
    return {};
  });
}

/** Lagrer tid, vanskelighet og smak for én matlaging. `seenVersion` er notatet brukeren så. */
export async function saveFeedback(
  cookedId: string,
  seenVersion: string | null,
  input: DishFeedback,
): Promise<FeedbackResult> {
  const feedback = DishFeedback.safeParse(input);
  const seen = Uuid.nullable().safeParse(seenVersion);
  if (!isUuid(cookedId) || !seen.success || !feedback.success) return { error: INVALID };
  return change<FeedbackResult>(async (calendar) => {
    const { outcome, version } = await calendar.saveFeedback(cookedId, seen.data, feedback.data);
    return outcome === "changed" ? { error: FEEDBACK_CHANGED } : { ...toResult(outcome), version };
  });
}

/** «Ikke foreslå igjen»: retten er ute av forslagene til valget oppheves, men finnes fortsatt i søk. */
export async function blockDish(recipeId: string, blocked: boolean): Promise<CalendarResult> {
  if (typeof blocked !== "boolean") return { error: INVALID };
  return change(async (calendar) => {
    const known = (await publishedRecipeViews()).some((view) => view.id === recipeId);
    // Valget kan alltid oppheves, også når oppskriften er borte.
    if (blocked && !known) return { error: RECIPE_GONE };
    await calendar.setBlocked(recipeId, blocked);
    return {};
  });
}

/** Angrer en endring brukerens KI-assistent har gjort. */
export async function undoAgentCalendarChange(changeId: string): Promise<CalendarResult> {
  if (!isUuid(changeId)) return { error: INVALID };
  return change(async () =>
    (await undoAgentChange(changeId)) ? {} : { error: AGENT_CHANGE_KEPT },
  );
}

/** Sletter historikken for godt. Planen fra i dag og fremover blir stående. */
export async function clearMealHistory(): Promise<CalendarResult> {
  return change(async (calendar) => {
    await calendar.clearHistory(todayInNorway());
    return {};
  });
}
