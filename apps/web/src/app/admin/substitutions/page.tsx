import type { Metadata } from "next";
import Link from "next/link";
import type { Ingredient } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { loadDbRecipes } from "@/lib/supabase/recipe";
import { loadSubstitutionsForRecipe } from "@/lib/supabase/ingredient-substitution";
import { addSubstitution, clearSubstitutionsForRecipe } from "./actions";

export const metadata: Metadata = {
  title: "Substitusjoner (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser DB-oppskrifter + substitusjoner per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

const STATUS_BANNER: Record<string, { tone: string; text: string }> = {
  ok: {
    tone: "bg-green-50 text-green-800 border-green-200",
    text: "Substitusjonen er lagret.",
  },
  cleared: {
    tone: "bg-green-50 text-green-800 border-green-200",
    text: "Substitusjonene for oppskriften ble fjernet.",
  },
  invalid: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Noe i skjemaet var ugyldig (sjekk linje, confidence og kilde-URL).",
  },
  noalts: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Du må oppgi minst ett erstatnings-alternativ.",
  },
  unknownalt: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Minst én alternativ-id finnes ikke i ingrediensregisteret. Velg id-er fra forslagslista.",
  },
  nosource: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Kildetittel er påkrevd (provenance).",
  },
  nostore: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Supabase er ikke konfigurert i dette miljøet – ingenting ble lagret.",
  },
  error: {
    tone: "bg-red-50 text-red-800 border-red-200",
    text: "Klarte ikke å lagre. Sjekk at linjen finnes i oppskriften, og prøv igjen.",
  },
};

// Korpus (Matvaretabellen) for navneoppslag + alternativ-velger. Fixture-id → ingrediens.
const corpusById = new Map<string, Ingredient>(
  matvaretabellenImport.ingredients.map((ingredient) => [ingredient.id, ingredient] as const),
);
// Bro fra DB-lagrings-uuid → navn (samme deterministiske mapping som seeden), så en oppskriftslinjes
// ingrediens (lagret som uuid) kan vises med navn.
const mapId = createFixtureIdToUuidMapper();
const nameByStorageUuid = new Map<string, string>(
  matvaretabellenImport.ingredients.map(
    (ingredient) => [mapId(ingredient.id), ingredient.canonicalName] as const,
  ),
);

function lineLabel(ingredientId: string): string {
  return nameByStorageUuid.get(ingredientId) ?? ingredientId;
}

function altLabel(ingredientId: string): string {
  return corpusById.get(ingredientId)?.canonicalName ?? ingredientId;
}

export default async function AdminSubstitutionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const banner = status ? STATUS_BANNER[status] : undefined;
  const recipes = await loadDbRecipes();
  const substitutionsByRecipe = new Map(
    await Promise.all(
      recipes.map(
        async (recipe) => [recipe.id, await loadSubstitutionsForRecipe(recipe.id)] as const,
      ),
    ),
  );

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-sm text-gray-500">
        <Link href="/admin" className="hover:underline">
          ← Admin
        </Link>
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-gray-900">Substitusjoner</h1>
      <p className="mt-2 text-sm text-gray-600">
        Legg inn konkrete erstatnings-alternativer for en ingredienslinje (ADR 0124). Alternativene
        vises på oppskriftssiden og i matlagingsmodus. Kun oppskrifter som finnes i databasen kan få
        substitusjoner (skrivingen kobler mot oppskriftens linjer).
      </p>

      {banner ? (
        <div className={`mt-6 rounded-md border px-4 py-3 text-sm ${banner.tone}`}>
          {banner.text}
        </div>
      ) : null}

      {/* Felles datalist over korpuset, brukt av alle alternativ-feltene. */}
      <datalist id="ingredient-corpus">
        {matvaretabellenImport.ingredients.map((ingredient) => (
          <option key={ingredient.id} value={ingredient.id}>
            {ingredient.canonicalName}
          </option>
        ))}
      </datalist>

      {recipes.length === 0 ? (
        <p className="mt-8 text-sm text-gray-500">
          Ingen oppskrifter i databasen (eller Supabase er ikke konfigurert her).
        </p>
      ) : (
        <div className="mt-8 space-y-8">
          {recipes.map((recipe) => {
            const subs = substitutionsByRecipe.get(recipe.id) ?? [];
            return (
              <section key={recipe.id} className="rounded-md border border-gray-200 p-4">
                <h2 className="text-lg font-semibold text-gray-900">{recipe.title}</h2>

                {subs.length > 0 ? (
                  <ul className="mt-3 space-y-1 text-sm text-gray-700">
                    {subs.map((sub) => {
                      const line = recipe.ingredients[sub.recipeIngredientPosition];
                      const lineName = line
                        ? lineLabel(line.ingredientId)
                        : `linje ${sub.recipeIngredientPosition}`;
                      return (
                        <li key={sub.id}>
                          <span className="font-medium">{lineName}</span> ↔{" "}
                          {sub.alternatives.map((a) => altLabel(a.ingredientId)).join(", ")}
                          {sub.rationale ? (
                            <span className="text-gray-400"> · {sub.rationale}</span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-gray-400">Ingen substitusjoner ennå.</p>
                )}

                <form
                  action={addSubstitution}
                  className="mt-4 space-y-3 border-t border-gray-100 pt-4"
                >
                  <input type="hidden" name="recipeId" value={recipe.id} />
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-sm font-medium text-gray-900">
                        Ingredienslinje <span className="text-red-600">*</span>
                      </label>
                      <select
                        name="position"
                        required
                        className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
                      >
                        {recipe.ingredients.map((line, index) => (
                          <option key={index} value={index}>
                            {index + 1}. {lineLabel(line.ingredientId)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-900">
                        Confidence (0–1)
                      </label>
                      <input
                        name="confidence"
                        type="number"
                        min={0}
                        max={1}
                        step={0.1}
                        defaultValue={0.7}
                        className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-900">
                      Alternativer (ingrediens-id-er, kommaseparert){" "}
                      <span className="text-red-600">*</span>
                    </label>
                    <input
                      name="alternatives"
                      type="text"
                      required
                      list="ingredient-corpus"
                      placeholder="ing-mvt-olivenolje, ing-mvt-rapsolje"
                      className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 font-mono text-sm shadow-sm focus:border-gray-500 focus:outline-none"
                    />
                    <p className="mt-1 text-xs text-gray-500">
                      Begynn å skrive for å søke i ingrediensregisteret; velg id-en (f.eks.
                      «ing-mvt-olivenolje»). Skill flere med komma.
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-900">
                      Begrunnelse (valgfri)
                    </label>
                    <input
                      name="rationale"
                      type="text"
                      placeholder="f.eks. for en melkefri variant"
                      className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-sm font-medium text-gray-900">
                        Kildetittel <span className="text-red-600">*</span>
                      </label>
                      <input
                        name="sourceTitle"
                        type="text"
                        required
                        className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-900">
                        Kilde-URL (valgfri)
                      </label>
                      <input
                        name="sourceUrl"
                        type="url"
                        placeholder="https://…"
                        className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      className="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700"
                    >
                      Legg til substitusjon
                    </button>
                  </div>
                </form>

                {subs.length > 0 ? (
                  <form action={clearSubstitutionsForRecipe} className="mt-3">
                    <input type="hidden" name="recipeId" value={recipe.id} />
                    <button type="submit" className="text-xs text-red-600 hover:underline">
                      Fjern alle substitusjoner for denne oppskriften
                    </button>
                  </form>
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </main>
  );
}
