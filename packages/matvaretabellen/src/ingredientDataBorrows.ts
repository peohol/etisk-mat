import { IngredientDataBorrow } from "@etisk-mat/domain";
import { matvaretabellenImport } from "./snapshot";

/**
 * Kuratert register over deklarative datalån (ADR 0130): ingredienser som mangler egen næring/tetthet i
 * Matvaretabellen, og hvilken korpus-ingrediens de låner fra. Definert ÉN gang og gjeldende i ALLE
 * oppskrifter (web + worker). Kun næring + tetthet – IKKE miljø/dyrevelferd.
 *
 * Hvert lån valideres mot domeneskjemaet, og UTLÅNEREN må finnes i korpuset (sporbarhet – brukeren skal
 * kunne følge lenken til kilden). Låntakeren kan være et pipeline-utkast (ikke nødvendigvis i korpuset).
 */
export const INGREDIENT_DATA_BORROWS: readonly IngredientDataBorrow[] = [
  {
    ingredientId: "ing-limesaft",
    nutritionFromId: "ing-mvt-sitronsaft",
    densityFromId: "ing-mvt-sitronsaft",
    rationale:
      "Limesaft har ingen egen oppføring i Matvaretabellen; sitronsaft er en nær identisk sitrusjuice " +
      "(svært likt næringsinnhold og tetthet).",
  },
  {
    ingredientId: "ing-kajennepepper",
    nutritionFromId: "ing-mvt-chilipulver",
    densityFromId: "ing-mvt-chilipulver",
    rationale:
      "Kajennepepper har ingen egen oppføring i Matvaretabellen; chilipulver er ernæringsmessig nær " +
      "identisk (repo-eier-beslutning).",
  },
  {
    ingredientId: "ing-vineddik",
    nutritionFromId: "ing-mvt-eplecidereddik",
    densityFromId: "ing-mvt-eplecidereddik",
    rationale:
      "Vineddik har ingen egen oppføring i Matvaretabellen; eplecidereddik er en ernæringsmessig " +
      "nær identisk eddik (~5 % eddiksyre, ubetydelig næringsinnhold) med samme tetthet.",
  },
  {
    ingredientId: "ing-rodlok",
    nutritionFromId: "ing-mvt-lok",
    densityFromId: "ing-mvt-lok",
    rationale:
      "Rødløk er en løksort uten egen oppføring i Matvaretabellen; ernærings- og tetthetsmessig " +
      "behandles den som løk (ing-mvt-lok), i tråd med etablert praksis (coleslaw).",
  },
  {
    ingredientId: "ing-vaniljeekstrakt",
    densityFromId: "ing-mvt-vann",
    rationale:
      "Antakelse: vaniljeekstrakt regnes som vann (1 g/ml), fordi ingen godkjent kilde har tettheten " +
      "(repo-eier-beslutning, regel c2f57179, ADR 0184 pkt. 7).",
  },
  {
    ingredientId: "ing-dijonsennep",
    densityFromId: "ing-mvt-sennep",
    rationale:
      "Dijonsennep har ingen egen oppføring i Matvaretabellen; en teskje veier omtrent det samme som " +
      "vanlig sennep. Bare vekten lånes: vanlig sennep er søtet, så næringen passer ikke (#683, #718).",
  },
  {
    ingredientId: "ing-sterk-chilisaus",
    densityFromId: "ing-mvt-eplecidereddik",
    rationale:
      "Sterk chilisaus (tabascotypen) har ingen egen oppføring i Matvaretabellen; den er tyntflytende og " +
      "består mest av eddik. Bare vekten lånes. Saltet gjør sausen trolig litt tyngre enn eddik (#738).",
  },
].map((borrow) => IngredientDataBorrow.parse(borrow));

// Håndhev at hver utlåner finnes i Matvaretabellen-korpuset. Et lån som peker på en ukjent utlåner
// ville gitt en død kilde-lenke og ingen data å låne – kast ved innlasting (fanges av tester).
const CORPUS_IDS = new Set(matvaretabellenImport.ingredients.map((ingredient) => ingredient.id));
for (const borrow of INGREDIENT_DATA_BORROWS) {
  for (const lenderId of [borrow.nutritionFromId, borrow.densityFromId]) {
    if (lenderId !== undefined && !CORPUS_IDS.has(lenderId)) {
      throw new Error(
        `Datalån for «${borrow.ingredientId}» viser til ukjent utlåner «${lenderId}» ` +
          "(ikke i Matvaretabellen-korpuset). Utlåneren må finnes for sporbarhet (ADR 0130).",
      );
    }
  }
}
