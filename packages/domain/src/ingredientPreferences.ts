import { z } from "zod";
import { Allergen } from "./allergen";
import { Id } from "./common";
import { IngredientCategory } from "./ingredient";

/**
 * Brukerpreferanser for ingredienser: hva som skal UTELATES, og hva som kan ERSTATTES.
 *
 * Minimalt og personvernsvennlig: ingen navn/adresse e.l. – kun valg knyttet til mat. Modellen er
 * lagringsuavhengig (brukes både av den innloggede profilen og av «hva kan jeg lage»-matchingen).
 *
 * En substitusjonsregel sier «erstatt X med ett av alternativene» der X er enten en hel KATEGORI
 * (f.eks. all `kjøtt`) eller en bestemt ingrediens. Eksempel: alltid erstatte kjøtt med tofu/bønner.
 */
export const SubstitutionRule = z
  .object({
    /** Erstatt alle ingredienser i denne kategorien (f.eks. `kjøtt`). */
    fromCategory: IngredientCategory.optional(),
    /** ...eller erstatt én bestemt ingrediens. Nøyaktig én av from-feltene skal være satt. */
    fromIngredientId: Id.optional(),
    /** Foretrukne alternativer, i prioritert rekkefølge. */
    toIngredientIds: z.array(Id).min(1),
  })
  .superRefine((rule, ctx) => {
    const fromCount = (rule.fromCategory ? 1 : 0) + (rule.fromIngredientId ? 1 : 0);
    if (fromCount !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Substitusjonsregel må ha nøyaktig én av fromCategory/fromIngredientId.",
        path: ["fromCategory"],
      });
    }
  });
export type SubstitutionRule = z.infer<typeof SubstitutionRule>;

export const IngredientPreferences = z.object({
  /** Ingredienser brukeren aldri vil ha (utelates som krav). */
  excludedIngredientIds: z.array(Id).default([]),
  /** Hele kategorier brukeren vil utelate (f.eks. all `kjøtt`). */
  excludedCategories: z.array(IngredientCategory).default([]),
  /**
   * Allergener (av de 14 merkepliktige) brukeren vil filtrere bort som standard. Retter med en
   * ingrediens som inneholder et valgt allergen skjules. Se `detectAllergens`/`Allergen`.
   */
  excludedAllergens: z.array(Allergen).default([]),
  /** Erstatningsregler som brukes når mulig. */
  substitutions: z.array(SubstitutionRule).default([]),
});
export type IngredientPreferences = z.infer<typeof IngredientPreferences>;

/** Tomme preferanser (ingen utelatelser/erstatninger). */
export const EMPTY_INGREDIENT_PREFERENCES: IngredientPreferences = {
  excludedIngredientIds: [],
  excludedCategories: [],
  excludedAllergens: [],
  substitutions: [],
};
