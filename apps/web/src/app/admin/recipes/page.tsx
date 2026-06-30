import type { Metadata } from "next";
import Link from "next/link";
import { publishedRecipes } from "@/lib/recipe-data";
import { loadRecipeAdminStates } from "@/lib/supabase/recipe-admin-state";
import { Banner, EmptyState, PageHeader, Section } from "../_components/admin-ui";
import type { PillTone } from "../_components/labels";
import { ConfirmDeleteButton } from "../ingredient-registry/ConfirmDeleteButton";
import { deleteRecipe, hideRecipe, restoreRecipe } from "./actions";

export const metadata: Metadata = {
  title: "Oppskrifter (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser admins skjul/slett-overlegg fra Supabase per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

const STATUS_BANNER: Record<string, { tone: PillTone; text: string }> = {
  hidden: {
    tone: "success",
    text: "Oppskriften er skjult. Du kan gjenopprette den når som helst.",
  },
  deleted: {
    tone: "success",
    text: "Oppskriften er slettet permanent.",
  },
  restored: {
    tone: "success",
    text: "Oppskriften er gjenopprettet og vises igjen.",
  },
  permanent: {
    tone: "warning",
    text: "Permanent slettede oppskrifter kan ikke gjenopprettes.",
  },
  nostore: {
    tone: "warning",
    text: "Databasen er ikke tilgjengelig i dette miljøet – ingen endring ble lagret.",
  },
  error: {
    tone: "danger",
    text: "Klarte ikke å lagre endringen. Prøv igjen.",
  },
};

/** En oppskrift slik admin-listen viser den (tittel + slug; tittel faller tilbake til slug). */
interface RecipeRow {
  slug: string;
  title: string;
}

function RecipeMeta({ recipe }: { recipe: RecipeRow }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className="font-medium text-gray-900">{recipe.title}</span>
    </div>
  );
}

export default async function AdminRecipesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const banner = status ? STATUS_BANNER[status] : undefined;

  // Live fra DB (ADR 0142): admin-lista speiler de faktisk publiserte oppskriftene i databasen, ikke
  // det innebakte bundlet. Degraderer til bundlet uten Supabase (dev/CI), via `publishedRecipes()`.
  const recipes = await publishedRecipes();
  const titleBySlug = new Map(recipes.map((recipe) => [recipe.slug, recipe.title]));
  const states = await loadRecipeAdminStates();
  const overlaySlugs = new Set(states.map((state) => state.recipeSlug));

  // Tittel for en overlagt slug; faller tilbake til selve slug-en for «foreldreløse» overlegg der
  // oppskriften ikke (lenger) finnes i det live DB-korpuset, slik at de aldri blir usynlige i admin.
  const toRow = (slug: string): RecipeRow => ({ slug, title: titleBySlug.get(slug) ?? slug });

  const visible: RecipeRow[] = recipes
    .filter((recipe) => !overlaySlugs.has(recipe.slug))
    .map((recipe) => ({ slug: recipe.slug, title: recipe.title }));
  const hidden = states
    .filter((state) => state.state === "hidden")
    .map((state) => toRow(state.recipeSlug));
  const deleted = states
    .filter((state) => state.state === "deleted")
    .map((state) => toRow(state.recipeSlug));

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <PageHeader
        title="Oppskrifter"
        lede={
          <>
            Styr hvilke publiserte oppskrifter som vises i appen. <strong>Skjul</strong> tar
            oppskriften ut av visningen, men beholder den så du kan gjenopprette den senere.{" "}
            <strong>Slett</strong> fjerner den permanent og kan ikke angres.
          </>
        }
      />

      {banner ? <Banner tone={banner.tone}>{banner.text}</Banner> : null}

      <Section title="Synlige" count={visible.length}>
        {visible.length === 0 ? (
          <EmptyState>Ingen synlige oppskrifter.</EmptyState>
        ) : (
          <ul className="space-y-3">
            {visible.map((recipe) => (
              <li
                key={recipe.slug}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 p-4"
              >
                <RecipeMeta recipe={recipe} />
                <div className="flex items-center gap-2">
                  <Link
                    href={`/admin/recipes/${recipe.slug}/edit`}
                    className="rounded border border-blue-300 px-3 py-1 text-sm font-medium text-blue-700 hover:bg-blue-50"
                  >
                    Rediger
                  </Link>
                  <form action={hideRecipe}>
                    <input type="hidden" name="recipeSlug" value={recipe.slug} />
                    <button
                      type="submit"
                      className="rounded border border-gray-300 px-3 py-1 text-sm font-medium text-gray-800 hover:bg-gray-50"
                    >
                      Skjul
                    </button>
                  </form>
                  <form action={deleteRecipe}>
                    <input type="hidden" name="recipeSlug" value={recipe.slug} />
                    <ConfirmDeleteButton label="Slett" confirmLabel="Ja, slett permanent" />
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Skjulte" count={hidden.length}>
        {hidden.length === 0 ? (
          <EmptyState>Ingen skjulte oppskrifter.</EmptyState>
        ) : (
          <ul className="space-y-3">
            {hidden.map((recipe) => (
              <li
                key={recipe.slug}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4"
              >
                <RecipeMeta recipe={recipe} />
                <div className="flex items-center gap-2">
                  <form action={restoreRecipe}>
                    <input type="hidden" name="recipeSlug" value={recipe.slug} />
                    <button
                      type="submit"
                      className="rounded bg-green-600 px-3 py-1 text-sm font-medium text-white hover:bg-green-700"
                    >
                      Gjenopprett
                    </button>
                  </form>
                  <form action={deleteRecipe}>
                    <input type="hidden" name="recipeSlug" value={recipe.slug} />
                    <ConfirmDeleteButton label="Slett" confirmLabel="Ja, slett permanent" />
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {deleted.length > 0 ? (
        <Section title="Slettet permanent" count={deleted.length}>
          <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
            {deleted.map((recipe) => (
              <li key={recipe.slug} className="flex items-center justify-between gap-3 p-3">
                <RecipeMeta recipe={recipe} />
                <span className="text-xs text-gray-400">Kan ikke gjenopprettes</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </main>
  );
}
