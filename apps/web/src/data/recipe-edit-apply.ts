// Bygger den redigerte ingredienslista for et admin-overlegg (RecipeOverride, ADR 0132) fra admins
// mengde-/enhetsendringer og linjefjerninger. Rent og testbart; ingen I/O. Gjenbruker domenets
// `displayToCanonical` så den kanoniske mengden ALLTID stemmer med visningsmengden (RecipeIngredient-
// invarianten) – admin jobber kun med visningstall, omregningen er deterministisk.
//
// Avgrenset til slice 4a: mengde/enhet (g/ml/ts/ss/stk) + fjerning. Tillegg av ingredienser, utstyr og
// stegtekst (agent-sporet) kommer i senere slices.

import { RecipeIngredient, displayToCanonical, type DisplayUnit } from "@etisk-mat/domain";

/** Admins mengde-/enhetsendring på én eksisterende linje. */
export interface LineQuantityEdit {
  linePosition: number;
  displayQuantity: number;
  displayUnit: DisplayUnit;
  /** Valgfri fritekstnote (uten mengde – håndheves av detektoren, ikke her). */
  note?: string;
}

/** Ingrediensdata mengdeomregningen kan trenge (kun `stk` → gram krever standardvekt). */
export interface LineConversionFacts {
  gramPerPiece?: number;
}

/**
 * Bygger ÉN redigert `RecipeIngredient` fra originalen + admins mengde/enhet. Den kanoniske mengden
 * regnes deterministisk fra visningsmengden (g/ml/ts/ss); `stk` får kanonisk gram KUN når standardvekt
 * finnes (ellers lagres linjen uten kanonisk mengde – tillatt for telt vare, ADR 0029). Ikke-mengde-felt
 * (form/condition/pynt/seksjon/underoppskrift) bevares. Kaster `ZodError` ved ugyldig resultat.
 */
export function buildEditedIngredientLine(
  original: RecipeIngredient,
  edit: { displayQuantity: number; displayUnit: DisplayUnit; note?: string },
  facts: LineConversionFacts = {},
): RecipeIngredient {
  let canonicalQuantity: number | undefined;
  let canonicalUnit: "g" | "ml" | undefined;
  if (edit.displayUnit !== "stk") {
    const canonical = displayToCanonical(edit.displayQuantity, edit.displayUnit);
    canonicalQuantity = canonical.quantity;
    canonicalUnit = canonical.unit;
  } else if (facts.gramPerPiece !== undefined) {
    const canonical = displayToCanonical(edit.displayQuantity, "stk", {
      gramPerPiece: facts.gramPerPiece,
    });
    canonicalQuantity = canonical.quantity;
    canonicalUnit = canonical.unit;
  }
  // `stk` uten standardvekt: ingen kanonisk mengde (telt vare, ADR 0029) – bevisst utelatt.

  return RecipeIngredient.parse({
    ingredientId: original.ingredientId,
    displayQuantity: edit.displayQuantity,
    displayUnit: edit.displayUnit,
    ...(canonicalQuantity !== undefined ? { canonicalQuantity, canonicalUnit } : {}),
    ...(edit.note ? { note: edit.note } : {}),
    // Bevar ikke-mengde-feltene (mengdeendring rører dem ikke).
    ...(original.form !== undefined ? { form: original.form } : {}),
    ...(original.condition !== undefined ? { condition: original.condition } : {}),
    ...(original.isGarnish !== undefined ? { isGarnish: original.isGarnish } : {}),
    ...(original.section !== undefined ? { section: original.section } : {}),
    ...(original.subRecipeId !== undefined ? { subRecipeId: original.subRecipeId } : {}),
  });
}

/** En linjes redigeringstilstand i et helt sett: enten fjernet, endret mengde, eller uendret. */
export interface LineEditState {
  /** Fjern linja helt. */
  removed?: boolean;
  /** Ny mengde/enhet (utelatt ⇒ behold originalens mengde). */
  quantity?: { displayQuantity: number; displayUnit: DisplayUnit; note?: string };
}

/**
 * Bygger hele den redigerte ingredienslista fra originalene + per-linje-tilstand. Fjernede linjer
 * droppes; mengde-endrede bygges om (kanonisk re-regnet); uendrede beholdes. Rekkefølgen bevares for de
 * gjenværende. Ren funksjon. `factsByIngredientId` gir standardvekt for `stk`-linjer.
 */
export function buildOverrideIngredients(
  original: readonly RecipeIngredient[],
  editsByPosition: ReadonlyMap<number, LineEditState>,
  factsByIngredientId: ReadonlyMap<string, LineConversionFacts>,
): RecipeIngredient[] {
  const result: RecipeIngredient[] = [];
  original.forEach((line, position) => {
    const edit = editsByPosition.get(position);
    if (edit?.removed) return;
    if (edit?.quantity) {
      result.push(
        buildEditedIngredientLine(
          line,
          edit.quantity,
          factsByIngredientId.get(line.ingredientId) ?? {},
        ),
      );
    } else {
      result.push(line);
    }
  });
  return result;
}
