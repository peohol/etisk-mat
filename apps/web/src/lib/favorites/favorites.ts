// Server-side favoritthjelpere: kanonisk subjekt-oppslag, knappetilstand og «Mine favoritter».
//
// Subjekt-id-er er LAGRINGS-id-ene (uuid) fra dev-seeden (ADR 0049): oppskrifter mappes
// deterministisk fra fixture-id, og ingredienser kanoniseres som i seeden – eksempelingredienser
// med Matvaretabellen-motpart peker på den importerte raden (delt slug), resten på sin egen rad.
// Slik peker en favoritt alltid på samme rad som resten av appen bruker.
//
// Lesing/skriving av selve favorittene skjer med AUTH-klienten (RLS: egne rader). Oppslag av
// live-ingredienser (navn/slug) bruker service-role (ingredients-tabellen er server-only) og skal
// derfor ALDRI importeres fra en klientkomponent.

import type { Favorite, FavoriteKind, Ingredient } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper, SupabaseFavoriteRepository } from "@etisk-mat/repository";
import {
  loadCatalogueIngredientBySlug,
  loadIngredientCatalogue,
} from "@/data/ingredient-catalogue";
import { resolveIngredientStorageId } from "@/data/ingredient-id-bridge";
import { publishedRecipeViews } from "@/lib/recipe-data";
import { isRecipeSlugVisible, loadRecipeVisibility } from "@/lib/recipe-visibility";
import { loadAllEntityImages, resolveEntityImageUrl } from "@/lib/supabase/entity-image";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";

const mapId = createFixtureIdToUuidMapper();

/** Et favoriserbart subjekt: lagrings-id (uuid) + visningsdata. */
export interface FavoriteSubject {
  subjectId: string;
  title: string;
  href: string;
}

/**
 * Slår opp subjektet for en favoritt på (kind, slug) – KUN i appens egne data, så det kan ikke
 * favoriseres vilkårlige id-er. Returnerer null for ukjent slug (eller når oppslaget krever en
 * ukonfigurert Supabase).
 */
export async function resolveFavoriteSubject(
  kind: FavoriteKind,
  slug: string,
): Promise<FavoriteSubject | null> {
  if (typeof window !== "undefined") {
    throw new Error("resolveFavoriteSubject er kun server-side.");
  }
  if (kind === "recipe") {
    const view = (await publishedRecipeViews()).find((recipe) => recipe.slug === slug);
    if (!view) return null;
    return { subjectId: mapId(view.id), title: view.title, href: `/oppskrifter/${view.slug}` };
  }

  // Ingrediens: samme katalog som oversikten og ingredienssiden.
  const ingredient = await loadCatalogueIngredientBySlug(slug);
  if (!ingredient) return null;
  return {
    subjectId: resolveIngredientStorageId(ingredient.id),
    title: ingredient.canonicalName,
    href: `/ingredienser/${ingredient.slug}`,
  };
}

/** Tilstand for favorittknappen på en side. Null → knappen vises ikke (ikke innlogget e.l.). */
export interface FavoriteButtonState {
  kind: FavoriteKind;
  slug: string;
  active: boolean;
}

/**
 * Tilstanden for favorittknappen for innlogget bruker, eller null når knappen ikke skal vises
 * (ikke innlogget, ukjent subjekt eller Supabase ikke konfigurert). Kaster aldri.
 */
export async function getFavoriteButtonState(
  kind: FavoriteKind,
  slug: string,
): Promise<FavoriteButtonState | null> {
  const user = await getAuthenticatedUser();
  const client = await createSupabaseAuthClient();
  if (!user || !client) return null;
  const subject = await resolveFavoriteSubject(kind, slug);
  if (!subject) return null;
  try {
    const favorites = await SupabaseFavoriteRepository.fromSupabaseClient(client).listForUser(
      user.id,
    );
    const active = favorites.some(
      (favorite) => favorite.kind === kind && favorite.subjectId === subject.subjectId,
    );
    return { kind, slug, active };
  } catch (error) {
    console.error("Feil ved henting av favorittstatus:", error);
    return null;
  }
}

/** Én rad i «Mine favoritter» (med nok info til lenke + fjerning). */
export interface FavoriteListItem {
  favoriteId: string;
  kind: FavoriteKind;
  title: string;
  href: string | null;
  /** Miniatyrbilde (ADR 0150), når subjektet har ett. */
  imageUrl?: string;
}

/**
 * Innlogget brukers favoritter med oppløste titler/lenker. Subjekter som ikke lenger finnes vises
 * som «(ukjent)» uten lenke, slik at de fortsatt kan fjernes. Null når ikke innlogget/konfigurert.
 */
export async function listMyFavorites(): Promise<FavoriteListItem[] | null> {
  const user = await getAuthenticatedUser();
  const client = await createSupabaseAuthClient();
  if (!user || !client) return null;

  let favorites: Favorite[];
  try {
    favorites = await SupabaseFavoriteRepository.fromSupabaseClient(client).listForUser(user.id);
  } catch (error) {
    console.error("Feil ved henting av favoritter:", error);
    return null;
  }
  if (favorites.length === 0) return [];

  // Oppskrifter: lagrings-id → visning (publiserte + admin-godkjente). Skjulte/slettede oppskrifter
  // (admin-overlegg, ADR 0085) utelates, så de vises som «(ukjent)» uten lenke.
  const recipeVisibility = await loadRecipeVisibility();
  const recipeBySubjectId = new Map(
    (await publishedRecipeViews())
      .filter((view) => isRecipeSlugVisible(view.slug, recipeVisibility))
      .map((view) => [mapId(view.id), view]),
  );

  // Ingredienser: lagrings-id → ingrediensen i katalogen (navn, lenke og bilde som på ingredienssiden).
  const ingredientBySubjectId = favorites.some((favorite) => favorite.kind === "ingredient")
    ? new Map(
        (await loadIngredientCatalogue()).map((ingredient) => [
          resolveIngredientStorageId(ingredient.id),
          ingredient,
        ]),
      )
    : new Map<string, Ingredient>();

  // Miniatyrbilder (ADR 0150).
  const images = await loadAllEntityImages();

  return favorites.map((favorite) => {
    if (favorite.kind === "recipe") {
      const view = recipeBySubjectId.get(favorite.subjectId);
      return {
        favoriteId: favorite.id,
        kind: favorite.kind,
        title: view?.title ?? "(ukjent oppskrift)",
        href: view ? `/oppskrifter/${view.slug}` : null,
        imageUrl: view
          ? (resolveEntityImageUrl(images, "recipe", view.id) ?? undefined)
          : undefined,
      };
    }
    const ingredient = ingredientBySubjectId.get(favorite.subjectId);
    return {
      favoriteId: favorite.id,
      kind: favorite.kind,
      title: ingredient?.canonicalName ?? "(ukjent ingrediens)",
      href: ingredient ? `/ingredienser/${ingredient.slug}` : null,
      imageUrl: ingredient
        ? (resolveEntityImageUrl(images, "ingredient", ingredient.id) ?? undefined)
        : undefined,
    };
  });
}
