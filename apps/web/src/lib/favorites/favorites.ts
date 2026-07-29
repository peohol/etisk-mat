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

import { exampleIngredientIdToMatvaretabellenId } from "@etisk-mat/example-data";
import type { Favorite, FavoriteKind } from "@etisk-mat/domain";
import {
  createFixtureIdToUuidMapper,
  SupabaseFavoriteRepository,
  SupabaseIngredientRepository,
} from "@etisk-mat/repository";
import { ingredients as catalogueIngredients } from "@/data/ingredients";
import { resolveIngredientStorageId } from "@/data/ingredient-registry";
import { loadPublishedIngredients } from "@/data/published-ingredients";
import { publishedRecipeViews } from "@/lib/recipe-data";
import { isRecipeSlugVisible, loadRecipeVisibility } from "@/lib/recipe-visibility";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadAllEntityImages, resolveEntityImageUrl } from "@/lib/supabase/entity-image";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";

const mapId = createFixtureIdToUuidMapper();

/** Kanonisk fixture-id for en ingrediens (Matvaretabellen-motparten der den finnes, som i seeden). */
function canonicalIngredientFixtureId(id: string): string {
  return exampleIngredientIdToMatvaretabellenId[id] ?? id;
}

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

  // Ingrediens: katalogen først (samme oppløsning som ingredienssiden), ellers live-raden.
  const catalogue = catalogueIngredients.find((ingredient) => ingredient.slug === slug);
  if (catalogue) {
    return {
      subjectId: mapId(canonicalIngredientFixtureId(catalogue.id)),
      title: catalogue.canonicalName,
      href: `/ingredienser/${catalogue.slug}`,
    };
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  try {
    const live = (await SupabaseIngredientRepository.fromSupabaseClient(admin).list()).find(
      (ingredient) => ingredient.slug === slug,
    );
    if (!live) return null;
    return {
      subjectId: live.id,
      title: live.canonicalName,
      href: `/ingredienser/${live.slug}`,
    };
  } catch (error) {
    console.error("Feil ved oppslag av ingrediens for favoritt:", error);
    return null;
  }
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

  // Ingredienser: live-radene dekker alle seedede subjekter (service-role; tom ved feil/ukonfigurert).
  const ingredientBySubjectId = new Map<string, { name: string; slug: string }>();
  const admin = createSupabaseAdminClient();
  const hasIngredientFavorite = favorites.some((favorite) => favorite.kind === "ingredient");
  if (admin && hasIngredientFavorite) {
    try {
      for (const ingredient of await SupabaseIngredientRepository.fromSupabaseClient(
        admin,
      ).list()) {
        ingredientBySubjectId.set(ingredient.id, {
          name: ingredient.canonicalName,
          slug: ingredient.slug,
        });
      }
    } catch (error) {
      console.error("Feil ved oppslag av ingrediensnavn for favoritter:", error);
    }
  }

  // Lagrings-id (uuid) → katalog-fixture-id, den motsatte veien av `resolveIngredientStorageId`.
  // Entitetsbilder (ADR 0150) på en katalog-ingrediens er nøklet på fixture-id-en (samme som
  // ingredienssiden), mens en favoritts `subjectId` er lagrings-uuid-en. Bygges fra den PER-FORESPØRSEL
  // publiserte katalogen (ikke den statiske `catalogueIngredients`) så en ingrediens som bare er
  // publisert via et aktivt datalån (utlåner uten egen oppskrift, ADR 0130/0131) også broes riktig.
  const catalogueFixtureIdByStorageId = hasIngredientFavorite
    ? new Map(
        (await loadPublishedIngredients()).map((ingredient) => [
          resolveIngredientStorageId(ingredient.id),
          ingredient.id,
        ]),
      )
    : new Map<string, string>();

  // Miniatyrbilder (ADR 0150): oppskrifter nøklet på sin egen id, ingredienser på katalog-fixture-id-en
  // når subjektet er en katalog-ingrediens (broen over), ellers direkte på lagrings-id-en (live-only).
  const images = await loadAllEntityImages();

  return favorites.map((favorite) => {
    if (favorite.kind === "recipe") {
      const view = recipeBySubjectId.get(favorite.subjectId);
      return {
        favoriteId: favorite.id,
        kind: favorite.kind,
        title: view?.title ?? "(ukjent oppskrift)",
        href: view ? `/oppskrifter/${view.slug}` : null,
        imageUrl: view ? (resolveEntityImageUrl(images, "recipe", view.id) ?? undefined) : undefined,
      };
    }
    const ingredient = ingredientBySubjectId.get(favorite.subjectId);
    const ingredientEntityId =
      catalogueFixtureIdByStorageId.get(favorite.subjectId) ?? favorite.subjectId;
    return {
      favoriteId: favorite.id,
      kind: favorite.kind,
      title: ingredient?.name ?? "(ukjent ingrediens)",
      href: ingredient ? `/ingredienser/${ingredient.slug}` : null,
      imageUrl: ingredient
        ? (resolveEntityImageUrl(images, "ingredient", ingredientEntityId) ?? undefined)
        : undefined,
    };
  });
}
