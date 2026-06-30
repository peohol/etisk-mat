import { z } from "zod";
import { Id, IsoDateTime } from "./common";
import { IngredientPreferences } from "./ingredientPreferences";

/**
 * Det innloggede brukerlaget – bevisst MINIMALT med personopplysninger (ADR 0046).
 *
 * Vi lagrer kun det som trengs for funksjonene: en id (= auth-bruker-id) og e-post som brukernavn.
 * INGEN navn, adresse, telefon, profilbilde e.l. Selve e-post/passord forvaltes av auth-laget
 * (Supabase Auth); her speiler `UserProfile` bare id + e-post for visning/kobling.
 */
export const UserProfile = z.object({
  /** = auth-bruker-id (uuid). */
  id: Id,
  /** E-post som brukernavn. Eneste direkte personopplysning vi lagrer selv. */
  email: z.string().email(),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type UserProfile = z.infer<typeof UserProfile>;

/**
 * Sorteringsvalg for oppskriftslisten (speiler web-filtrene i RecipesList).
 * «ratio-*» = skår per krone.
 */
export const RecipeSortKey = z.enum([
  "relevance",
  "rating",
  "price",
  "health",
  "environment",
  "ethics",
  "ratio-health",
  "ratio-environment",
  "ratio-ethics",
]);
export type RecipeSortKey = z.infer<typeof RecipeSortKey>;

/** Sorteringsretning: høy→lav (desc) eller lav→høy (asc). */
export const RecipeSortDirection = z.enum(["desc", "asc"]);
export type RecipeSortDirection = z.infer<typeof RecipeSortDirection>;

/** Diett-flagg brukeren kan filtrere på som standard. */
export const DietPreferences = z.object({
  vegansk: z.boolean().default(false),
  vegetarisk: z.boolean().default(false),
  glutenfri: z.boolean().default(false),
});
export type DietPreferences = z.infer<typeof DietPreferences>;

/** Lagrede standardvalg for oppskriftsfiltrering (speiler filtrene i RecipesList). */
export const RecipeFilterPreferences = z.object({
  sort: RecipeSortKey.default("relevance"),
  /** Sorteringsretning for valgt sortering (ignoreres for "relevance"). */
  sortDir: RecipeSortDirection.default("desc"),
  /** Mål-kalorier per porsjon (skalerer pris-/ratio-tall). `null` = naturlig (ingen skalering). */
  targetKcal: z.number().positive().nullable().default(null),
  /**
   * Når `true` brukes `targetKcal` også som standard kcal-mål når man åpner en oppskrift, slik at
   * oppskriftens naturlige kcal/porsjon overstyres automatisk. `false` = bare i søket (oppskriften
   * beholder sin egen kcal til brukeren ev. oppgir et mål der).
   */
  applyTargetKcalAsDefault: z.boolean().default(false),
  /** Måltidstagger som forhåndsvelges (f.eks. "middag", "suppe"). */
  meals: z.array(z.string().min(1)).default([]),
  /** Minimum helseskår (0 = ingen grense). */
  minHealth: z.number().min(0).max(100).default(0),
  /** Minimum miljøskår (0 = ingen grense). */
  minEnvironment: z.number().min(0).max(100).default(0),
  /** Minimum etikkskår (0 = ingen grense). */
  minEthics: z.number().min(0).max(100).default(0),
  diets: DietPreferences.default({}),
});
export type RecipeFilterPreferences = z.infer<typeof RecipeFilterPreferences>;

/**
 * En brukers samlede preferanser: standard oppskriftsfiltre + ingrediens-preferanser (utelat/erstatt,
 * gjenbrukt fra `IngredientPreferences`). Mates inn i oppskriftslisten og «hva kan jeg lage».
 */
export const UserPreferences = z.object({
  userId: Id,
  recipeFilters: RecipeFilterPreferences.default({}),
  ingredients: IngredientPreferences.default({}),
  /** «Hva har jeg»-utvalget (ingrediens-id-er), lagret så brukeren slipper å fylle ut på nytt. */
  pantryIngredientIds: z.array(Id).default([]),
  updatedAt: IsoDateTime,
});
export type UserPreferences = z.infer<typeof UserPreferences>;

/** Hva en favoritt peker på. */
export const FavoriteKind = z.enum(["recipe", "ingredient"]);
export type FavoriteKind = z.infer<typeof FavoriteKind>;

/**
 * En brukers favorittmarkering av en oppskrift eller ingrediens. Én markering per (bruker, type,
 * subjekt) håndheves i persistenslaget (UNIQUE).
 */
export const Favorite = z.object({
  id: Id,
  userId: Id,
  kind: FavoriteKind,
  /** Oppskrift-id eller ingrediens-id, avhengig av `kind`. */
  subjectId: Id,
  createdAt: IsoDateTime,
});
export type Favorite = z.infer<typeof Favorite>;

/** Standardpreferanser for en ny bruker (tomme filtre/ingrediens-preferanser). */
export function defaultUserPreferences(userId: string, updatedAt: string): UserPreferences {
  return UserPreferences.parse({ userId, updatedAt });
}
