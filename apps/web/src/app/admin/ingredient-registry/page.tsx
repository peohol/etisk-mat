import type { Metadata } from "next";
import { INGREDIENT_CATEGORY_LABELS_NB } from "@etisk-mat/domain";
import type { Ingredient } from "@etisk-mat/domain";
import { recipeUsageByStorageId } from "@/data/ingredient-registry";
import { getLiveIngredients } from "@/data/live-ingredients";
import { publishedRecipes } from "@/lib/recipe-data";
import { Banner, EmptyState, Pill, PageHeader, Section } from "../_components/admin-ui";
import type { PillTone } from "../_components/labels";
import { deleteIngredientFromRegistry } from "./actions";
import { ConfirmDeleteButton } from "./ConfirmDeleteButton";

export const metadata: Metadata = {
  title: "Ingrediensregister (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser ingrediensene fra Supabase per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

const STATUS_BANNER: Record<string, { tone: PillTone; text: string }> = {
  deleted: {
    tone: "success",
    text: "Ingrediensen er slettet fra registeret.",
  },
  inuse: {
    tone: "warning",
    text: "Ingrediensen er i bruk i minst én oppskrift og kan ikke slettes.",
  },
  nostore: {
    tone: "warning",
    text: "Databasen er ikke tilgjengelig i dette miljøet – ingenting ble slettet.",
  },
  error: {
    tone: "danger",
    text: "Klarte ikke å slette ingrediensen. Den kan fortsatt være i bruk i en oppskrift. Prøv igjen.",
  },
};

function categoryLabel(category: Ingredient["category"]): string {
  return INGREDIENT_CATEGORY_LABELS_NB[category] ?? category;
}

function IngredientMeta({ ingredient, usedIn }: { ingredient: Ingredient; usedIn?: number }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className="font-medium text-gray-900">{ingredient.canonicalName}</span>
      <Pill>{categoryLabel(ingredient.category)}</Pill>
      {usedIn !== undefined ? (
        <Pill tone="info">{usedIn === 1 ? "1 oppskrift" : `${usedIn} oppskrifter`}</Pill>
      ) : null}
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
  // Bruksopptelling mot de LIVE publiserte oppskriftene (ADR 0142), så «N oppskrifter»/«ubrukt»
  // speiler DB-korpuset. Degraderer til bundlet uten Supabase via `publishedRecipes()`.
  const usage = recipeUsageByStorageId(await publishedRecipes());
  const items = result.status === "ok" ? result.items : [];
  const unused = items.filter((item) => (usage.get(item.ingredient.id) ?? 0) === 0);
  const used = items.filter((item) => (usage.get(item.ingredient.id) ?? 0) > 0);

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <PageHeader
        title="Ingrediensregister"
        lede="Alle ingrediensene du har samlet. De beholdes selv om oppskrifter fjernes, så arbeidet i hver ingrediens tas vare på. Her kan du slette ingredienser som ikke er i bruk i noen oppskrift – det kan ikke angres."
      />

      {banner ? <Banner tone={banner.tone}>{banner.text}</Banner> : null}

      {result.status === "not_configured" ? (
        <Banner tone="neutral">
          Databasen er ikke tilgjengelig i dette miljøet, så registeret kan ikke vises her.
        </Banner>
      ) : result.status === "error" ? (
        <Banner tone="danger">
          Klarte ikke å hente ingrediensene fra databasen. Prøv igjen senere.
        </Banner>
      ) : (
        <>
          <Section
            title="Ubrukte"
            count={unused.length}
            description="Ingredienser som ikke brukes i noen oppskrift. Disse kan slettes."
          >
            {unused.length === 0 ? (
              <EmptyState>
                Ingen ubrukte ingredienser – alt i registeret er i bruk i minst én oppskrift. 🎉
              </EmptyState>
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

          <Section title="I bruk" count={used.length}>
            {used.length === 0 ? (
              <EmptyState>Ingen ingredienser er i bruk ennå.</EmptyState>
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
