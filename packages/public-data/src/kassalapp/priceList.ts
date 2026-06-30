import { z } from "zod";
import type { EvidenceItem } from "@etisk-mat/domain";
import { buildKassalappPriceEvidenceCore } from "./evidence";
import { KASSALAPP_PRICE_DENYLIST } from "./priceDenylist";
import selectionJson from "./fixtures/kassalapp-price-selection.json";

/**
 * Committet prisliste-snapshot fra Kassalapp + byggeren som gjør den om til `price`-`EvidenceItem`-er.
 *
 * Snapshotet (`fixtures/kassalapp-price-selection.json`) er resultatet av den live, rate-limit-vennlige
 * innhentingen (`scripts/acquirePriceList.ts`) over den kuraterte ingrediens→produkt-mappingen
 * (`ingredientMap.ts`). Prisene er faktatall (NOK/kg) med Kassalapp-attribusjon – ingen skår.
 * Denne fila gjør INGEN nettverkskall: den leser bare den committede JSON-en og validerer den.
 */

/** Én rad i prisliste-snapshotet: ett representativt produkt → NOK/kg for én ingrediens. */
export const KassalappPriceSelectionRow = z.object({
  /** Matvaretabellen-ingrediens-id. */
  ingredientId: z.string().min(1),
  /** Pinnet strekkode (kan være null for løsvekt-/butikk-koder uten ekte EAN). */
  ean: z.string().nullable().optional(),
  /** Det valgte produktets navn. */
  productName: z.string().min(1),
  /** Butikken prisen ble observert i. */
  store: z.string().nullable().optional(),
  /** Pris per kilo i NOK (faktatall) – HOVEDTALLET (det kuraterte, representative produktet). */
  nokPerKg: z.number().positive(),
  /** Nedre «typisk» kr/kg (trimmet bånd fra sammenlignbare hverdagsvarer, ekskl. økologisk/premium). */
  nokPerKgLow: z.number().positive().optional(),
  /** Øvre «typisk» kr/kg. */
  nokPerKgHigh: z.number().positive().optional(),
  /** Antall sammenlignbare varer båndet bygger på. */
  bandSampleSize: z.number().int().nonnegative().optional(),
  currency: z.literal("NOK"),
  /** Pakkeprisen (NOK) prisen ble regnet fra. */
  sourcePrice: z.number().nullable().optional(),
  /** Pakkestørrelse + enhet (etter omregning til vekt/volum/stykk-basis). */
  packageWeight: z.number().positive(),
  packageUnit: z.string().min(1),
  /** Om pakkestørrelsen kom fra de strukturerte feltene eller ble tolket fra navnet. */
  weightSource: z.enum(["field", "name"]),
  /** Hva NOK/kg-omregningen bygde på. */
  basis: z.enum(["weight", "volume", "piece"]),
  /** Produkt-URL (kildelenke). */
  url: z.string().nullable().optional(),
  /** Hentetidspunkt (ISO). */
  retrievedAt: z.string().min(1),
});
export type KassalappPriceSelectionRow = z.infer<typeof KassalappPriceSelectionRow>;

export const KassalappPriceSelection = z.array(KassalappPriceSelectionRow);

/**
 * Det validerte prisliste-snapshotet (faktatall fra Kassalapp), MINUS denylistede ingredienser
 * (vann o.l., ADR 0139). Denylisten håndheves her – ved kilden – så ALLE konsumenter (prisbevis,
 * oppskriftsskåring og ingrediens-/handleliste-prisvisninger som leser denne lista direkte) er dekket
 * av én vakt, og en eventuell stray-rad i snapshot-fila aldri kan bli til en feilaktig pris.
 */
export const kassalappPriceSelection: KassalappPriceSelectionRow[] = KassalappPriceSelection.parse(
  selectionJson,
).filter((row) => !KASSALAPP_PRICE_DENYLIST.has(row.ingredientId));

/** Bygger ett `price`-`EvidenceItem` (NOK/kg) fra én snapshot-rad. */
export function buildKassalappPriceEvidenceFromSelection(
  row: KassalappPriceSelectionRow,
): EvidenceItem {
  return buildKassalappPriceEvidenceCore({
    ingredientId: row.ingredientId,
    nokPerKg: row.nokPerKg,
    productName: row.productName,
    storeName: row.store,
    ean: row.ean,
    packageWeight: row.packageWeight,
    packageUnit: row.packageUnit,
    sourcePrice: row.sourcePrice,
    basis: row.basis,
    url: row.url,
    retrievedAt: row.retrievedAt,
  });
}

/**
 * Alt kildebelagt PRISbevis (Kassalapp) per ingrediens-id, fra det committede snapshotet. Mates inn i
 * `estimateRecipePricePerServing` (sammen med øvrige bevis) for å vise «≈ X kr per porsjon».
 */
export function buildKassalappPriceEvidenceMap(
  rows: readonly KassalappPriceSelectionRow[],
): Map<string, EvidenceItem[]> {
  const map = new Map<string, EvidenceItem[]>();
  for (const row of rows) {
    // Denylistede ingredienser (vann o.l., ADR 0139) blir aldri prisbevis – defensiv vakt mot en
    // eventuell stray-rad i snapshotet (selve hentingen er allerede denylistet i `runPriceAcquire`).
    if (KASSALAPP_PRICE_DENYLIST.has(row.ingredientId)) continue;
    map.set(row.ingredientId, [buildKassalappPriceEvidenceFromSelection(row)]);
  }
  return map;
}

export const kassalappPriceEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> =
  buildKassalappPriceEvidenceMap(kassalappPriceSelection);
