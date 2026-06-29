import type { Metadata } from "next";
import type { Ingredient } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadIngredientDataBorrows } from "@/lib/supabase/ingredient-data-borrow";
import { loadPublishedPipelineData } from "@/data/published-recipes";
import { EmptyState, PageHeader } from "../_components/admin-ui";
import {
  DataBorrowAdmin,
  type AdminBorrow,
  type CorpusItem,
  type Lender,
} from "./DataBorrowAdmin";

export const metadata: Metadata = {
  title: "Datalån (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser lagrede datalån per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

// Matvaretabellen-korpuset: gyldige UTLÅNERE (ingredienser med egne, kildebelagte data + ingrediensside).
const lenderIngredients: Ingredient[] = matvaretabellenImport.ingredients;

// Hele korpuset (Matvaretabellen + pipeline-utkast): mulige LÅNTAKERE og navneoppslag.
const borrowerIngredients: Ingredient[] = [
  ...matvaretabellenImport.ingredients,
  ...loadPublishedPipelineData().ingredientDrafts,
];
const nameById = new Map<string, string>(
  borrowerIngredients.map((ingredient) => [ingredient.id, ingredient.canonicalName] as const),
);

function nameFor(id: string): string {
  return nameById.get(id) ?? id;
}

/** Dedupliserer et korpus på vanlig navn og sorterer norsk (jargonfritt søk på navn → id). */
function toCorpusItems(ingredients: Ingredient[]): CorpusItem[] {
  const byName = new Map<string, CorpusItem>();
  for (const ingredient of ingredients) {
    if (!byName.has(ingredient.canonicalName)) {
      byName.set(ingredient.canonicalName, { id: ingredient.id, name: ingredient.canonicalName });
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, "nb"));
}

const borrowerCorpus = toCorpusItems(borrowerIngredients);
const lenderCorpus = toCorpusItems(lenderIngredients);

function lenderRef(id: string | undefined): Lender | undefined {
  if (id === undefined) return undefined;
  return { id, name: nameFor(id) };
}

export default async function AdminDataBorrowPage() {
  const stored = await loadIngredientDataBorrows();
  const borrows: AdminBorrow[] = stored
    .map((borrow) => ({
      ingredientId: borrow.ingredientId,
      borrowerName: nameFor(borrow.ingredientId),
      ...(lenderRef(borrow.nutritionFromId)
        ? { nutritionFrom: lenderRef(borrow.nutritionFromId) }
        : {}),
      ...(lenderRef(borrow.densityFromId)
        ? { densityFrom: lenderRef(borrow.densityFromId) }
        : {}),
      rationale: borrow.rationale,
    }))
    .sort((a, b) => a.borrowerName.localeCompare(b.borrowerName, "nb"));

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <PageHeader
        title="Datalån mellom ingredienser"
        lede="Noen ingredienser mangler egne tall for næring eller vekt (tetthet) i Matvaretabellen. Her kan du la en slik ingrediens «låne» tallene fra en svært lik ingrediens som har dem – for eksempel limesaft som låner fra sitronsaft. Lånet gjelder i alle oppskrifter, og bare næring og vekt lånes (aldri miljø eller dyrevelferd). De lånte tallene vises med kilde og en «lånt fra»-merking for brukerne."
      />

      {borrowerCorpus.length === 0 ? (
        <div className="mt-8">
          <EmptyState>Ingen ingredienser å vise.</EmptyState>
        </div>
      ) : (
        <DataBorrowAdmin
          borrows={borrows}
          borrowerCorpus={borrowerCorpus}
          lenderCorpus={lenderCorpus}
        />
      )}
    </main>
  );
}
