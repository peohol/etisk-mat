import { z } from "zod";
import { IsoDateTime } from "./common";

/**
 * Admin-overlegg for å slette en katalog-/korpus-ingrediens (Matvaretabellen eller pipeline-utkast;
 * ADR 0167). Slike ingredienser bygges fra committede fixtures, ikke fra en levende ingrediensrad
 * admin kan fjerne alene, så sletting lagres som én overleggspost per ingrediens som filtreres bort
 * ved bygging av katalogen – speiler oppskriftenes `deleted`-tilstand (ADR 0085). Slettingen angres ved
 * å fjerne overlegget: alt annet om ingrediensen (navn, kategori, bilde, datalån) ligger urørt.
 *
 * Nøkles på ingrediensens FIXTURE-id (f.eks. «ing-mvt-yoghurt»), samme id katalogen selv bruker – ikke
 * UUID-en den ev. er lagret under i `ingredients`.
 */
export const IngredientAdminState = z.object({
  ingredientKey: z.string().min(1),
  createdAt: IsoDateTime,
});
export type IngredientAdminState = z.infer<typeof IngredientAdminState>;

/** Slettede fixture-id-er utledet fra overleggene – brukt til å filtrere katalogen. */
export function deletedIngredientKeys(
  states: readonly IngredientAdminState[],
): ReadonlySet<string> {
  return new Set(states.map((state) => state.ingredientKey));
}
