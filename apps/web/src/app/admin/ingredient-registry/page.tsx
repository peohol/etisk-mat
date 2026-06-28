import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { INGREDIENT_CATEGORY_LABELS_NB } from "@etisk-mat/domain";
import type { Ingredient } from "@etisk-mat/domain";
import { recipeUsageByStorageId } from "@/data/ingredient-registry";
import { getLiveIngredients } from "@/data/live-ingredients";
import { loadPublishedPipelineData } from "@/data/published-recipes";
import { deleteIngredientFromRegistry } from "./actions";
import { ConfirmDeleteButton } from "./ConfirmDeleteButton";

export const metadata: Metadata = {
  title: "Ingrediensregister (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser ingrediensene fra Supabase per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

const STATUS_BANNER: Record<string, { tone: string; text: string }> = {
  deleted: {
    tone: "bg-green-50 text-green-800 border-green-200",
    text: "Ingrediensen er slettet fra registeret.",
  },
  inuse: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Ingrediensen er i bruk i minst én oppskrift og kan ikke slettes.",
  },
  nostore: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Supabase er ikke konfigurert i dette miljøet – ingenting ble slettet.",
  },
  error: {
    tone: "bg-red-50 text-red-800 border-red-200",
    text: "Klarte ikke å slette ingrediensen. Den kan fortsatt være referert av en oppskrift i databasen. Prøv igjen.",
  },
};

function categoryLabel(category: Ingredient["category"]): string {
  return INGREDIENT_CATEGORY_LABELS_NB[category] ?? category;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function IngredientMeta({ ingredient, usedIn }: { ingredient: Ingredient; usedIn?: number }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className="font-medium text-gray-900">{ingredient.canonicalName}</span>
      <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
        {categoryLabel(ingredient.category)}
      </span>
      {usedIn !== undefined ? (
        <span className="rounded bg-blue-100 px-2 py-0.5 text-xs text-blue-900">
          {usedIn === 1 ? "1 oppskrift" : `${usedIn} oppskrifter`}
        </span>
      ) : null}
      <span className="text-xs text-gray-400">{ingredient.slug}</span>
    </div>
  );
}

export default async function AdminIngredientRegistryPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const banner = status ? STATUS_BANNER[status] : undefined;

  const result = await getLiveIngredients();
  const usage = recipeUsageByStorageId(loadPublishedPipelineData().recipes);
  const items = result.status === "ok" ? result.items : [];
  const unused = items.filter((item) => (usage.get(item.ingredient.id) ?? 0) === 0);
  const used = items.filter((item) => (usage.get(item.ingredient.id) ?? 0) > 0);

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <p className="text-sm text-gray-500">
        <Link href="/admin" className="hover:underline">
          ← Admin
        </Link>
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-gray-900">Ingrediensregister</h1>
      <p className="mt-2 text-sm text-gray-600">
        Alle ingrediensene i databasen. De beholdes uavhengig av oppskrifter – arbeidet i hver
        ingrediens tas vare på, så de slettes aldri automatisk når en oppskrift fjernes. Her kan du
        slette en ingrediens som ikke er i bruk i noen oppskrift. Sletting kan ikke angres.
      </p>

      {banner ? (
        <p className={`mt-4 rounded-lg border p-3 text-sm ${banner.tone}`}>{banner.text}</p>
      ) : null}

      {result.status === "not_configured" ? (
        <p className="mt-8 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
          Supabase er ikke konfigurert i dette miljøet, så registeret kan ikke vises her.
        </p>
      ) : result.status === "error" ? (
        <p className="mt-8 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Klarte ikke å hente ingrediensene fra databasen. Prøv igjen senere.
        </p>
      ) : (
        <>
          <Section title={`Ubrukte ingredienser (${unused.length})`}>
            {unused.length === 0 ? (
              <p className="text-sm text-gray-600">
                Ingen ubrukte ingredienser – alt i registeret er i bruk i minst én oppskrift. 🎉
              </p>
            ) : (
              <ul className="space-y-3">
                {unused.map(({ ingredient }) => (
                  <li
                    key={ingredient.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 p-4"
                  >
                    <IngredientMeta ingredient={ingredient} />
                    <form action={deleteIngredientFromRegistry}>
                      <input type="hidden" name="ingredientId" value={ingredient.id} />
                      <ConfirmDeleteButton />
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title={`I bruk (${used.length})`}>
            {used.length === 0 ? (
              <p className="text-sm text-gray-600">Ingen ingredienser er i bruk ennå.</p>
            ) : (
              <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                {used.map(({ ingredient }) => (
                  <li key={ingredient.id} className="p-3">
                    <IngredientMeta
                      ingredient={ingredient}
                      usedIn={usage.get(ingredient.id) ?? 0}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </main>
  );
}
