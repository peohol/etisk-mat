// Korrigerer per-porsjon-faktatall (næring/miljø/pris) for at brukeren måler opp AVRUNDEDE
// ingrediensmengder (de samme som vises i ingredienslisten), ikke de underliggende eksakte tallene.
//
// Per ingredienslinje er avrundingsforholdet `avrundet(vist mengde) / eksakt vist mengde`. Det er
// enhets-uavhengig (display→kanonisk-konvertering forkorter bort), så det kan brukes direkte på
// linjens bidrag til et hvilket som helst faktatall. Per porsjon:
//   verdi = (energiskala / antall_porsjoner) × Σ_linje (linjebidrag_ved_oppskriftens_base × forhold_linje)
import type { LineUnitOption } from "@/lib/recipe-line-units";
import { roundDisplayQuantity } from "@/lib/format-quantity";

/**
 * Avrundingsforhold for én ingredienslinje: `avrundet(skalert vist mengde) / skalert vist mengde`.
 * Returnerer 1 når linjen ikke har en mengde å avrunde (uspesifisert/0).
 */
export function roundingRatio(
  shown: Pick<LineUnitOption, "quantity" | "unit" | "isExact"> | null | undefined,
): number {
  if (shown == null || !(shown.quantity > 0)) return 1;
  return roundDisplayQuantity(shown.quantity, shown) / shown.quantity;
}

/**
 * Korrigert per-porsjon-verdi for én indikator, gitt hver linjes BASE-bidrag (hele oppskriften ved
 * dens egen porsjons-/energibase) og linjens avrundingsforhold. `energyScale` justerer for kcal-mål
 * (større/mindre porsjon), `baseServings` er oppskriftens standard antall porsjoner.
 */
export function correctedPerServing(
  baseContributionByLine: readonly (number | undefined)[],
  ratioByLine: readonly number[],
  energyScale: number,
  baseServings: number,
): number {
  if (!(baseServings > 0)) return 0;
  let total = 0;
  for (let i = 0; i < baseContributionByLine.length; i++) {
    const contribution = baseContributionByLine[i];
    if (contribution === undefined) continue;
    total += contribution * (ratioByLine[i] ?? 1);
  }
  return (energyScale / baseServings) * total;
}
