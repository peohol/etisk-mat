import type { RecipeIngredient } from "./recipe";

/**
 * Tørket og fersk urt er to ingredienser når begge finnes: vekt per teskje, næring og pris er ulike (#887).
 * Paret kjennes på navnet («Basilikum» og «Tørket basilikum»), så en ny tørket ingrediens tas i bruk uten
 * kodeendring.
 */

const DRIED_PREFIX = "tørket ";
const normalize = (text: string) => text.trim().toLowerCase().normalize("NFC");

export function driedIngredientName(baseName: string): string {
  const base = baseName.trim();
  return `Tørket ${base.charAt(0).toLowerCase()}${base.slice(1)}`;
}

/**
 * Riktig ingrediens for linjens tilstand: en «tørket» linje får den tørkede ingrediensen og en «fersk» linje
 * den ferske, når begge finnes. Ellers er id-en uendret. En tilstand linjen ikke oppgir, gjettes ikke.
 */
export function ingredientIdForCondition(
  line: Pick<RecipeIngredient, "ingredientId" | "condition">,
  ingredients: readonly { id: string; canonicalName: string }[],
): string {
  const condition = normalize(line.condition ?? "");
  const own = ingredients.find(({ id }) => id === line.ingredientId);
  if (own === undefined) return line.ingredientId;
  const name = normalize(own.canonicalName);
  const isDried = name.startsWith(DRIED_PREFIX);
  const wanted =
    condition === "tørket" && !isDried
      ? `${DRIED_PREFIX}${name}`
      : /^(fersk|frisk)$/u.test(condition) && isDried
        ? name.slice(DRIED_PREFIX.length)
        : undefined;
  return (
    ingredients.find(({ canonicalName }) => normalize(canonicalName) === wanted)?.id ??
    line.ingredientId
  );
}
