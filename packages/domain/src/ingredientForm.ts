import type { RecipeIngredient } from "./recipe";

/**
 * Samme råvare i en annen form er en egen ingrediens når begge finnes: tørket og fersk urt har ulik vekt per
 * teskje, næring og pris (#887), og hermetisk mais er saltet og prises uten lake (#913). Paret kjennes på navnet
 * («Mais» og «Hermetisk mais»), så en ny slik ingrediens tas i bruk uten kodeendring.
 */
interface IngredientForm {
  /** Tilstanden på linjen, slik modellen eller kilden skriver den. */
  condition: RegExp;
  /** Ordet foran råvaren i navnet, i entall og flertall. */
  prefix: RegExp;
  /** Navnet på ingrediensen i denne formen, ut fra navnet på råvaren. */
  nameOf: (base: string) => string;
}

const FORMS = {
  dried: {
    condition: /^tørket$/u,
    prefix: /^tørket\s+/u,
    nameOf: (base) => `Tørket ${base}`,
  },
  canned: {
    condition: /^hermeti(?:sk|ske|sert|serte)$/u,
    prefix: /^hermetiske?\s+/u,
    nameOf: (base) => `${base.endsWith("er") ? "Hermetiske" : "Hermetisk"} ${base}`,
  },
} satisfies Record<string, IngredientForm>;
export type IngredientFormKey = keyof typeof FORMS;

const FRESH = /^(?:fersk|frisk)e?$/u;
const normalize = (text: string) => text.trim().toLowerCase().normalize("NFC");

/** «Basilikum» → «Tørket basilikum», «Kikerter» → «Hermetiske kikerter». */
export function ingredientNameInForm(baseName: string, form: IngredientFormKey): string {
  const base = baseName.trim();
  return FORMS[form].nameOf(`${base.charAt(0).toLowerCase()}${base.slice(1)}`);
}

/** Formen et tilstandsord står for («tørket», «hermetisk»), eller `undefined`. */
export function ingredientFormOf(condition: string | undefined): IngredientFormKey | undefined {
  const word = normalize(condition ?? "");
  return (Object.keys(FORMS) as IngredientFormKey[]).find((key) => FORMS[key].condition.test(word));
}

/**
 * Riktig ingrediens for linjens tilstand: en «tørket» eller «hermetisert» linje får ingrediensen i den formen, og
 * en «fersk» linje den ferske, når begge finnes. Ellers er id-en uendret. En tilstand linjen ikke oppgir,
 * gjettes ikke.
 */
export function ingredientIdForCondition(
  line: Pick<RecipeIngredient, "ingredientId" | "condition">,
  ingredients: readonly { id: string; canonicalName: string }[],
): string {
  const own = ingredients.find(({ id }) => id === line.ingredientId);
  if (own === undefined) return line.ingredientId;
  const name = normalize(own.canonicalName);
  const ownForm = Object.values(FORMS).find(({ prefix }) => prefix.test(name));
  const wantedForm = ingredientFormOf(line.condition);
  const wanted =
    wantedForm !== undefined && ownForm === undefined
      ? normalize(ingredientNameInForm(name, wantedForm))
      : ownForm !== undefined && FRESH.test(normalize(line.condition ?? ""))
        ? name.replace(ownForm.prefix, "")
        : undefined;
  return (
    ingredients.find(({ canonicalName }) => normalize(canonicalName) === wanted)?.id ??
    line.ingredientId
  );
}
