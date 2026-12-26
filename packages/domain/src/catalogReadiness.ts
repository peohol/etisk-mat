import type { Recipe } from "./recipe";
import type { RecipeCandidate } from "./recipeCandidate";
import { isReadyForCatalog } from "./recipeServings";

/**
 * Når kan en oppskrift stå i den offentlige katalogen (ADR 0157, #775)? Den må være ferdig, ha gått gjennom
 * publiseringskontrollen i siste kjøring og stå på allowlisten, og det samme må hver underoppskrift i den.
 * Regelen brukes av «Gjør synlig», adminsidene og full seed.
 */
export interface CatalogGate {
  recipesById: ReadonlyMap<string, Recipe>;
  /** Oppskriftene som er godkjent for katalogen. Uten den stilles kravet ikke (verktøy og tester). */
  allowlist?: ReadonlySet<string>;
  /** Oppskrifter siste kjøring holdt tilbake eller ikke er ferdig med, se `heldRecipeIds`. */
  heldRecipeIds?: ReadonlySet<string>;
}

type OwnCatalogStatus = "not_found" | "not_published" | "not_allowlisted" | "ready";

export type CatalogReadiness =
  /** `recipeIds` er retten og alle underoppskriftene i den, som må inn i katalogen sammen. */
  | { status: "ready"; recipeIds: string[] }
  /** Retten selv er klar, men ikke underoppskriftene i `waitingFor`. */
  | { status: "waiting_for_sub_recipe"; waitingFor: string[] }
  | { status: Exclude<OwnCatalogStatus, "ready"> };

function ownStatus(recipeId: string, gate: CatalogGate): OwnCatalogStatus {
  const recipe = gate.recipesById.get(recipeId);
  if (recipe === undefined) return "not_found";
  if (!isReadyForCatalog(recipe) || gate.heldRecipeIds?.has(recipeId)) return "not_published";
  if (gate.allowlist !== undefined && !gate.allowlist.has(recipeId)) return "not_allowlisted";
  return "ready";
}

export function catalogReadiness(recipeId: string, gate: CatalogGate): CatalogReadiness {
  const status = ownStatus(recipeId, gate);
  if (status !== "ready") return { status };

  // Settet vokser mens det gås gjennom, så nøstede underoppskrifter kommer med, og en sirkel stopper.
  const recipeIds = new Set([recipeId]);
  for (const id of recipeIds) {
    for (const { subRecipeId } of gate.recipesById.get(id)?.ingredients ?? []) {
      if (subRecipeId !== undefined) recipeIds.add(subRecipeId);
    }
  }
  const waitingFor = [...recipeIds].filter((id) => ownStatus(id, gate) !== "ready");
  return waitingFor.length > 0
    ? { status: "waiting_for_sub_recipe", waitingFor }
    : { status: "ready", recipeIds: [...recipeIds] };
}

/**
 * Oppskriftene som ikke er sluppet gjennom publiseringskontrollen i siste kjøring. `status` i oppskriften
 * sier det ikke: den blir stående på `published` når en eldre oppskrift kjøres på nytt og holdes tilbake.
 */
export function heldRecipeIds(
  candidates: readonly Pick<RecipeCandidate, "recipeId" | "status">[],
): Set<string> {
  const idsWhere = (published: boolean) =>
    candidates.flatMap(({ recipeId, status }) =>
      recipeId !== undefined && (status === "published") === published ? [recipeId] : [],
    );
  const released = new Set(idsWhere(true));
  return new Set(idsWhere(false).filter((id) => !released.has(id)));
}
