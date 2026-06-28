import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { loadPublishedPipelineData } from "@/data/published-recipes";
import { loadRecipeAdminStates } from "@/lib/supabase/recipe-admin-state";
import { ConfirmDeleteButton } from "../ingredient-registry/ConfirmDeleteButton";
import { deleteRecipe, hideRecipe, restoreRecipe } from "./actions";

export const metadata: Metadata = {
  title: "Oppskrifter (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser admins skjul/slett-overlegg fra Supabase per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

const STATUS_BANNER: Record<string, { tone: string; text: string }> = {
  hidden: {
    tone: "bg-green-50 text-green-800 border-green-200",
    text: "Oppskriften er skjult. Du kan gjenopprette den når som helst.",
  },
  deleted: {
    tone: "bg-green-50 text-green-800 border-green-200",
    text: "Oppskriften er slettet permanent.",
  },
  restored: {
    tone: "bg-green-50 text-green-800 border-green-200",
    text: "Oppskriften er gjenopprettet og vises igjen.",
  },
  permanent: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Permanent slettede oppskrifter kan ikke gjenopprettes.",
  },
  nostore: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Supabase er ikke konfigurert i dette miljøet – ingen endring ble lagret.",
  },
  error: {
    tone: "bg-red-50 text-red-800 border-red-200",
    text: "Klarte ikke å lagre endringen. Prøv igjen.",
  },
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** En oppskrift slik admin-listen viser den (tittel + slug; tittel faller tilbake til slug). */
interface RecipeRow {
  slug: string;
  title: string;
}

function RecipeMeta({ recipe }: { recipe: RecipeRow }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className="font-medium text-gray-900">{recipe.title}</span>
      <span className="text-xs text-gray-400">{recipe.slug}</span>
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

  const recipes = loadPublishedPipelineData().recipes;
  const titleBySlug = new Map(recipes.map((recipe) => [recipe.slug, recipe.title]));
  const states = await loadRecipeAdminStates();
  const overlaySlugs = new Set(states.map((state) => state.recipeSlug));

  // Tittel for en overlagt slug; faller tilbake til selve slug-en for «foreldreløse» overlegg der
  // oppskriften ikke (lenger) finnes i den bundlede køen, slik at de aldri blir usynlige i admin.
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
      <p className="text-sm text-gray-500">
        <Link href="/admin" className="hover:underline">
          ← Admin
        </Link>
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-gray-900">Oppskrifter</h1>
      <p className="mt-2 text-sm text-gray-600">
        Styr hvilke publiserte oppskrifter som vises i appen. <strong>Skjul</strong> tar oppskriften
        ut av visningen, men beholder den så du kan gjenopprette den senere. <strong>Slett</strong>{" "}
        fjerner den permanent og kan ikke angres.
      </p>

      {banner ? (
        <p className={`mt-4 rounded-lg border p-3 text-sm ${banner.tone}`}>{banner.text}</p>
      ) : null}

      <Section title={`Synlige (${visible.length})`}>
        {visible.length === 0 ? (
          <p className="text-sm text-gray-600">Ingen synlige oppskrifter.</p>
        ) : (
          <ul className="space-y-3">
            {visible.map((recipe) => (
              <li
                key={recipe.slug}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 p-4"
              >
                <RecipeMeta recipe={recipe} />
                <div className="flex items-center gap-2">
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

      <Section title={`Skjulte (${hidden.length})`}>
        {hidden.length === 0 ? (
          <p className="text-sm text-gray-600">Ingen skjulte oppskrifter.</p>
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
        <Section title={`Slettet permanent (${deleted.length})`}>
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
