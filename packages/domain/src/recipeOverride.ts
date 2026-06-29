import { z } from "zod";
import { Id } from "./common";
import { RecipeIngredient } from "./recipe";

/**
 * Admin-overlegg for en oppskrifts ingrediensliste (ADR 0132, Fase 4 – slice 2).
 *
 * «Umiddelbar»-sporet i redigeringsflaten (mengde/enhet, slett ingrediens, legg til en ingrediens som
 * finnes i DB-en) lagrer den DETERMINISTISK redigerte ingredienslista her. Oppskriftsvisningen union-er
 * overlegget inn per forespørsel («DB vinner, bunt som fallback», som substitusjoner ADR 0124 og datalån
 * ADR 0131) og REGNER SKÅR PÅ NYTT fra den – admin overstyrer aldri skår (CLAUDE.md prinsipp 4/8).
 *
 * Nøklet på oppskriftens visnings-/fixture-id (f.eks. «recipe-eggerore»): ÉT overlegg per oppskrift,
 * siste vinner. Hele ingredienslista lagres (erstatt-semantikk), ikke en diff – enklest for lese-stien
 * og robust mot at bunt-oppskriften endres.
 */
export const RecipeOverride = z.object({
  recipeId: Id,
  /** Hele den redigerte ingredienslista (erstatter bunt-lista ved visning + re-skåring). */
  ingredients: z.array(RecipeIngredient).min(1),
  /** Best-effort aktør (innlogget admin-e-post), for provenans. Row-timestamps eies av DB-en. */
  updatedBy: z.string().min(1).optional(),
});
export type RecipeOverride = z.infer<typeof RecipeOverride>;
