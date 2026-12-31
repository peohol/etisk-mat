"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ShoppingNeed, ShoppingWeekdays, Uuid, type ShoppingPurchase } from "@etisk-mat/domain";
import { calendarShopping, previewShoppingChanges } from "@/lib/shopping-list/calendar-shopping";
import type { CalendarShoppingStore } from "@/lib/shopping-list/calendar-store";
import { CalendarChange, type TripChanges } from "@/lib/shopping-list/changes";

/* Endringer på handlelista fra kalenderen. Kryss oppdaterer ikke siden, så lista ikke hopper mens man går i butikken. */

export interface ShoppingResult {
  error?: string;
}

const INVALID = "Noe var galt med det som ble sendt. Last siden på nytt.";
const FAILED = "Klarte ikke å lagre. Prøv igjen.";
const UNAVAILABLE =
  "Handlelista er ikke tilgjengelig akkurat nå. Logg inn på nytt hvis det ikke hjelper å vente.";
const DISH_GONE = "Kalenderen er endret, så lista er oppdatert. Se over den og prøv igjen.";

const PATH = "/handleliste";
const MAX_AT_ONCE = 100;
const BoughtNeeds = z.array(ShoppingNeed).min(1).max(MAX_AT_ONCE);
const EarlierPurchases = z.array(ShoppingNeed).max(MAX_AT_ONCE);
const ItemText = z.string().trim().min(1).max(120);

async function change(
  action: (store: CalendarShoppingStore) => Promise<ShoppingResult | void>,
): Promise<ShoppingResult> {
  try {
    const store = await calendarShopping();
    if (!store) return { error: UNAVAILABLE };
    return (await action(store)) ?? {};
  } catch (error) {
    console.error("Endring på handlelista feilet:", error);
    return { error: FAILED };
  }
}

/**
 * Krysser av én vare, eller tar bort krysset. `needs` er det brukeren så: hvem som trenger varen, og hvor mye. `before`
 * er det som alt var handlet av den, når det trengtes mer.
 */
export async function setBought(
  needs: ShoppingNeed[],
  bought: boolean,
  before: ShoppingPurchase[] = [],
): Promise<ShoppingResult> {
  const parsed = BoughtNeeds.safeParse(needs);
  const earlier = EarlierPurchases.safeParse(before);
  if (!parsed.success || !earlier.success || typeof bought !== "boolean") return { error: INVALID };
  const [{ ingredientId }] = parsed.data as [ShoppingNeed];
  if ([...parsed.data, ...earlier.data].some((need) => need.ingredientId !== ingredientId)) {
    return { error: INVALID };
  }
  return change(async (store) => {
    if (!bought) return store.undoBuy(parsed.data, earlier.data);
    if (await store.buy(parsed.data)) return;
    revalidatePath(PATH);
    return { error: DISH_GONE };
  });
}

export async function saveShoppingWeekdays(weekdays: number[]): Promise<ShoppingResult> {
  const parsed = ShoppingWeekdays.safeParse(weekdays);
  if (!parsed.success) return { error: INVALID };
  return change(async (store) => {
    await store.setWeekdays(parsed.data);
    revalidatePath(PATH);
  });
}

export async function addOwnItem(id: string, text: string): Promise<ShoppingResult> {
  const item = z.object({ id: Uuid, text: ItemText }).safeParse({ id, text });
  if (!item.success) return { error: INVALID };
  return change(async (store) => {
    await store.addItem(item.data);
    revalidatePath(PATH);
  });
}

export async function setOwnItemBought(id: string, bought: boolean): Promise<ShoppingResult> {
  if (!Uuid.safeParse(id).success || typeof bought !== "boolean") return { error: INVALID };
  return change((store) => store.setItemBought(id, bought));
}

export async function removeOwnItems(ids: string[]): Promise<ShoppingResult> {
  const parsed = z.array(Uuid).min(1).max(MAX_AT_ONCE).safeParse(ids);
  if (!parsed.success) return { error: INVALID };
  return change(async (store) => {
    await store.removeItems(parsed.data);
    revalidatePath(PATH);
  });
}

export interface ShoppingPreview extends ShoppingResult {
  /** Null når forskjellen ikke kunne regnes ut. Det skal ikke hindre brukeren i å endre kalenderen. */
  trips?: TripChanges[] | null;
}

/** Hva en endring i kalenderen gjør med handlelista, før den lagres. */
export async function previewShopping(input: CalendarChange): Promise<ShoppingPreview> {
  const parsed = CalendarChange.safeParse(input);
  if (!parsed.success) return { error: INVALID };
  try {
    return { trips: await previewShoppingChanges(parsed.data) };
  } catch (error) {
    console.error("Forskjellen på handlelista kunne ikke regnes ut:", error);
    return { trips: null };
  }
}
