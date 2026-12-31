import { z } from "zod";
import { RecipeDiet } from "./animalOrigin";
import { Id, IsoDateTime } from "./common";
import { IngredientPreferences } from "./ingredientPreferences";

/**
 * Det innloggede brukerlaget – bevisst MINIMALT med personopplysninger (ADR 0046).
 *
 * Vi lagrer kun det som trengs for funksjonene: en id (= auth-bruker-id) og e-post som brukernavn.
 * INGEN navn, adresse, telefon, profilbilde e.l. Selve e-posten forvaltes av auth-laget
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
 * Sorteringsvalg for oppskriftslisten (speiler web-filtrene i RecipesList). «value-for-money» = «Mest for pengene»
 * (docs/scoring/value-for-money-1.0.0.md).
 */
export const RecipeSortKey = z.enum([
  "relevance",
  "rating",
  "price",
  "health",
  "environment",
  "welfare",
  "ethics",
  "value-for-money",
]);
export type RecipeSortKey = z.infer<typeof RecipeSortKey>;

/** Sorteringer som er tatt ut (skår per krone), og valget som har overtatt for dem. */
const RETIRED_SORT_KEYS: ReadonlyMap<unknown, RecipeSortKey> = new Map([
  ["ratio-health", "value-for-money"],
  ["ratio-environment", "value-for-money"],
  ["ratio-welfare", "value-for-money"],
  ["ratio-ethics", "value-for-money"],
]);

/**
 * Sorteringen et lagret eller innsendt valg betyr i dag. Gamle valg ligger på kontoer og enheter, og kan komme fra
 * faner og KI-agenter som ikke har fått med seg endringen. Alt annet slippes uendret videre til valideringen.
 */
export const currentSortKey = (value: unknown): unknown => RETIRED_SORT_KEYS.get(value) ?? value;

/** Sorteringsretning: høy→lav (desc) eller lav→høy (asc). */
export const RecipeSortDirection = z.enum(["desc", "asc"]);
export type RecipeSortDirection = z.infer<typeof RecipeSortDirection>;

/**
 * Hvordan mengdene vises når en oppskrift lages til et annet antall porsjoner (#998): tilpasset det som er lett å måle
 * og bruke opp, eller regnet rett fra porsjonene.
 */
export const QuantityMode = z.enum(["practical", "exact"]);
export type QuantityMode = z.infer<typeof QuantityMode>;

/** Lagrede standardvalg for oppskriftsfiltrering (speiler filtrene i RecipesList). */
export const RecipeFilterPreferences = z.object({
  sort: z.preprocess(currentSortKey, RecipeSortKey.default("relevance")),
  /** Sorteringsretning for valgt sortering (ignoreres for "relevance"). */
  sortDir: RecipeSortDirection.default("desc"),
  /** Mål-kalorier per porsjon (skalerer prisen). `null` = naturlig (ingen skalering). */
  targetKcal: z.number().positive().nullable().default(null),
  /**
   * Når `true` brukes `targetKcal` også som standard kcal-mål når man åpner en oppskrift, slik at
   * oppskriftens naturlige kcal/porsjon overstyres automatisk. `false` = bare i søket (oppskriften
   * beholder sin egen kcal til brukeren ev. oppgir et mål der).
   */
  applyTargetKcalAsDefault: z.boolean().default(false),
  /** Gjelder alle oppskrifter. Ligger her fordi det hører til porsjonene, som kaloritallet. */
  quantityMode: QuantityMode.default("practical"),
  /**
   * Valgte kategorier per dimensjon. Leses med `savedCategoryChoices`, som tåler id-er fra før #825 og
   * kategorier som er tatt ut, så et gammelt valg aldri gjør preferansene ugyldige.
   */
  meals: z.array(z.string().min(1)).default([]),
  servingRoles: z.array(z.string().min(1)).default([]),
  dishTypes: z.array(z.string().min(1)).default([]),
  /** Minimum helseskår (0 = ingen grense). */
  minHealth: z.number().min(0).max(100).default(0),
  /** Minimum miljøskår (0 = ingen grense). */
  minEnvironment: z.number().min(0).max(100).default(0),
  /** Minimum dyrevelferdsskår (0 = ingen grense). */
  minWelfare: z.number().min(0).max(100).default(0),
  /** Minimum etikkskår (0 = ingen grense). */
  minEthics: z.number().min(0).max(100).default(0),
  /** Bare vegetariske (også veganske) eller bare veganske retter. `null` = alle. */
  diet: RecipeDiet.nullable().default(null),
});
export type RecipeFilterPreferences = z.infer<typeof RecipeFilterPreferences>;

/**
 * Når hvert ingrediensvalg (allergen, ingrediens, kategori, bytte) sist ble endret, og på hvilken enhet.
 * Brukes til å avgjøre om et valg som kommer sent frem, alt er lagret eller er endret et annet sted.
 */
export const PreferenceChangeLog = z.record(
  z.object({ at: IsoDateTime, device: z.string().min(1).max(64), seq: z.number().int() }),
);
export type PreferenceChangeLog = z.infer<typeof PreferenceChangeLog>;

/** Enkeltvalg → ny verdi (f.eks. `allergen:melk` → `true`). `null` betyr at valget er tatt bort. */
export const PreferenceChange = z.record(z.unknown());
export type PreferenceChange = z.infer<typeof PreferenceChange>;

/** Valg gjort samtidig på én enhet. */
export const DeviceChange = z.object({
  /** Stigende per enhet. */
  seq: z.number().int().positive(),
  /** Kontoens siste lagring da siden leseren valgte på, ble laget. */
  basedOn: IsoDateTime,
  change: PreferenceChange,
});
export type DeviceChange = z.infer<typeof DeviceChange>;

/** Det en enhet sender når valgene skal lagres på kontoen. */
export const PreferenceUpdate = z.object({
  device: z.string().min(1).max(64),
  changes: z.array(DeviceChange).min(1),
});
export type PreferenceUpdate = z.infer<typeof PreferenceUpdate>;

/**
 * En brukers samlede preferanser: standard oppskriftsfiltre + ingrediens-preferanser (utelat/erstatt,
 * gjenbrukt fra `IngredientPreferences`). Mates inn i oppskriftslisten og «hva kan jeg lage».
 */
export const UserPreferences = z.object({
  userId: Id,
  recipeFilters: RecipeFilterPreferences.default({}),
  ingredients: IngredientPreferences.default({}),
  ingredientChanges: PreferenceChangeLog.default({}),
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
