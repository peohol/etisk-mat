import { z } from "zod";
import { PriceObservation, type EvidenceItem } from "@etisk-mat/domain";
import { buildKassalappPriceEvidenceCore } from "./evidence";
import type { AdjustedPrice } from "./priceAdjustment";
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

/**
 * Én rad i prisliste-snapshotet: ett representativt produkt → NOK/kg for én ingrediens. Samme form som
 * domenets `PriceObservation`, som også DB-radene bruker (ADR 0177), så fixturen og databasen leses likt.
 */
export const KassalappPriceSelectionRow = PriceObservation;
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

/** Bygger ett `price`-`EvidenceItem` (NOK/kg) fra én snapshot-rad, eventuelt med justert pris. */
export function buildKassalappPriceEvidenceFromSelection(
  row: KassalappPriceSelectionRow,
  adjustment?: AdjustedPrice,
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
    ...(adjustment ? { adjustment } : {}),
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
