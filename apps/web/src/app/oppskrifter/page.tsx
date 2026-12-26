import type { Metadata } from "next";
import Link from "next/link";
import { RecipesList } from "@/components/RecipesList";
import { loadRecipeVisibility, loadVisibleRecipeListItems } from "@/lib/recipe-visibility";
import { publishedRecipeViews } from "@/lib/recipe-data";
import { withLiveRatings } from "@/lib/ratings/card-ratings";
import { loadIngredientSearchItems } from "@/lib/search-data";
import { loadPreferences } from "@/app/konto/preferences-actions";
import type { PersistedPreferences } from "@/lib/preferences/types";
import { isCurrentUserAdmin } from "@/lib/supabase/admin-auth";

export const metadata: Metadata = {
  title: "Oppskrifter – Etisk mat",
};

// Leser ev. innlogget brukers lagrede filtre – kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

/**
 * Skjulte oppskrifter – egen seksjon KUN for admin, under de synlige oppskriftene (ADR 0152).
 * Gjør det mulig å finne tilbake til en skjult oppskrift og vise den igjen fra selve
 * oppskriftssiden (admin slipper gjennom skjul-vakten der).
 */
async function HiddenRecipesForAdmin() {
  const visibility = await loadRecipeVisibility();
  if (visibility.hidden.size === 0) return null;
  const hidden = (await publishedRecipeViews())
    .filter((view) => visibility.hidden.has(view.slug))
    .sort((a, b) => a.title.localeCompare(b.title, "nb"));
  if (hidden.length === 0) return null;
  return (
    <div className="emd-page" style={{ paddingTop: 0 }}>
      <section
        className="em-card em-card--pad"
        style={{ borderColor: "#f3d9a4", background: "#fffbeb" }}
      >
        <h2 className="em-display" style={{ fontSize: 17, marginBottom: 4 }}>
          Skjulte oppskrifter (vises bare for deg som administrator)
        </h2>
        <p className="em-faint" style={{ fontSize: 12.5, marginTop: 0 }}>
          Disse er skjult for besøkende. Åpne en oppskrift for å se den, redigere den eller vise den
          igjen.
        </p>
        <ul
          style={{
            margin: 0,
            padding: 0,
            listStyle: "none",
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          {hidden.map((view) => (
            <li key={view.slug}>
              <Link
                href={`/oppskrifter/${view.slug}`}
                className="em-chip"
                style={{ background: "#fef3c7", color: "#92400e", fontWeight: 600 }}
              >
                {view.title}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export default async function RecipesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  // Synlige oppskrifter = publiserte + admin-godkjente (ADR 0082) minus skjulte/slettede (ADR 0085).
  const visibleItems = await loadVisibleRecipeListItems();
  // Ekte brukervurderinger til kortene (snitt + antall), hentet i ett batch-kall.
  const items = await withLiveRatings(visibleItems);
  // Innlogget brukers serverlagrede preferanser (null → klienten bruker localStorage).
  const userPrefs = await loadPreferences();
  const isLoggedIn = userPrefs !== null;
  const serverInitial: PersistedPreferences | null = userPrefs
    ? {
        pantryIngredientIds: userPrefs.pantryIngredientIds,
        ingredients: userPrefs.ingredients,
        recipeFilters: userPrefs.recipeFilters,
      }
    : null;
  const isAdmin = await isCurrentUserAdmin();
  return (
    <>
      <RecipesList
        items={items}
        initialQuery={q ?? ""}
        isLoggedIn={isLoggedIn}
        serverInitial={serverInitial}
        ingredients={await loadIngredientSearchItems("published")}
      />
      {isAdmin ? <HiddenRecipesForAdmin /> : null}
    </>
  );
}
