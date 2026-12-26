import { z } from "zod";
import {
  isEan,
  parsePriceLookupKey,
  PriceItemForm,
  type IngredientPriceSnapshot,
  type PriceLookupItem,
  type PriceObservation,
} from "@etisk-mat/domain";
import formsJson from "./fixtures/price-item-forms.json";

/**
 * Om butikkvarene bak prisene er hele eller rensede (issue #645). Nye priser har merket i oppslaget
 * (`lookupKey`). Prisrader fra før det kan ikke endres (ADR 0177), så merkene for dem står i
 * `fixtures/price-item-forms.json` og legges på når raden leses. Uten merke er svaret ukjent, og prisen
 * brukes uten korreksjon og med forbehold.
 */
const PriceItemForms = z.object({
  _meta: z.object({ description: z.string(), checkedAt: z.string() }).passthrough(),
  items: z.array(
    z
      .object({
        ingredientId: z.string().min(1),
        ean: z.string().refine(isEan),
        form: PriceItemForm,
        support: z.enum(["documented", "inferred"]),
        productName: z.string().min(1),
        note: z.string().min(1).optional(),
      })
      .strict(),
  ),
  /**
   * «Typisk spenn» i det committede snapshotet ble samlet med et navnesøk uten at strekkodene ble lagret.
   * Spennet er bare merket der alle varene som passer utvalgsregelen, er av samme type.
   */
  snapshotBands: z.array(
    z.object({ ingredientId: z.string().min(1), form: PriceItemForm, note: z.string() }).strict(),
  ),
});

const forms = PriceItemForms.parse(formsJson);
const key = (ingredientId: string, ean: string): string => `${ingredientId}|${ean}`;
const formByItem = new Map(
  forms.items.map((item) => [key(item.ingredientId, item.ean), item.form] as const),
);
const snapshotBandForm = new Map(
  forms.snapshotBands.map((band) => [band.ingredientId, band.form] as const),
);

/** Varene som er merket i lista for eldre prisrader. */
export const REGISTERED_PRICE_ITEM_FORMS = forms.items;

/** Varene en prisrad bygger på, hovedvaren først, med merket fra oppslaget eller lista for eldre rader. */
export function priceItemsOf(
  observation: Pick<PriceObservation, "ingredientId" | "ean">,
  snapshot?: Pick<IngredientPriceSnapshot, "lookupKey">,
): PriceLookupItem[] {
  const items: PriceLookupItem[] =
    (snapshot ? parsePriceLookupKey(snapshot.lookupKey) : null) ??
    (observation.ean ? [{ codes: [observation.ean] }] : []);
  return items.map(({ codes, itemForm }) => {
    // Rader uten merke er fra før flere koder per vare var mulig.
    const form = itemForm ?? formByItem.get(key(observation.ingredientId, codes[0]!));
    return { codes, ...(form ? { itemForm: form } : {}) };
  });
}

/**
 * Prisobservasjonen med merkene som mangler på raden. Hver ende av spennet får merket fra raden selv;
 * eldre rader sier ikke hvilken vare som ga hver ende, så der gjelder merket bare når alle varene i
 * oppslaget er av samme type.
 */
export function withItemForms<T extends PriceObservation>(
  observation: T,
  snapshot?: Pick<IngredientPriceSnapshot, "lookupKey">,
): T {
  const items = priceItemsOf(observation, snapshot);
  const itemForm = observation.itemForm ?? items[0]?.itemForm;
  const sameForm = items.every((item) => item.itemForm === items[0]?.itemForm);
  const bandForm = snapshot
    ? sameForm
      ? items[0]?.itemForm
      : undefined
    : snapshotBandForm.get(observation.ingredientId);
  // Et spenn av stykkpriser er alt per spiselig kilo (`ediblePrice`).
  const end = (own: PriceItemForm | undefined) =>
    own ?? (observation.basis === "piece" ? undefined : bandForm);
  const lowItemForm = end(observation.lowItemForm);
  const highItemForm = end(observation.highItemForm);
  return {
    ...observation,
    ...(itemForm ? { itemForm } : {}),
    ...(observation.nokPerKgLow !== undefined && lowItemForm ? { lowItemForm } : {}),
    ...(observation.nokPerKgHigh !== undefined && highItemForm ? { highItemForm } : {}),
  };
}
