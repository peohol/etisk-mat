import type { Metadata } from "next";
import { INGREDIENT_CATEGORY_LABELS_NB, resolveIngredientCategoryId } from "@etisk-mat/domain";
import type { Ingredient } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { aliasesFor } from "@/data/ingredients";
import { loadDeletedIngredients, loadIngredientCatalogue } from "@/data/ingredient-catalogue";
import { loadAllEntityImages, resolveEntityImageUrl } from "@/lib/supabase/entity-image";
import { DeletedIngredients } from "./DeletedIngredients";
import { IngredientCategoryBrowser } from "@/components/IngredientCategoryBrowser";
import type {
  CategorizedIngredient,
  EditableFoodCategory,
} from "@/components/IngredientCategoryBrowser";
import type { StoredEntityImage } from "@etisk-mat/domain";
import { isCurrentUserAdmin } from "@/lib/supabase/admin-auth";
import { ingredientUsageByStorage } from "@/lib/ingredient-admin-data";
import { resolveIngredientStorageId } from "@/data/ingredient-id-bridge";
import { loadCategoryPlacements, loadFoodCategories } from "@/lib/supabase/food-category";

export const metadata: Metadata = {
  title: "Ingredienser – Etisk mat",
};

// Les fra databasen ved hver forespørsel (ikke ved bygg), slik at innholdet er ferskt.
export const dynamic = "force-dynamic";

function toCategorized(
  ingredient: Ingredient,
  categoryId: string,
  images: ReadonlyMap<string, StoredEntityImage>,
  unused: boolean,
): CategorizedIngredient {
  const aliases = aliasesFor(ingredient.id).map((alias) => alias.alias);
  const categoryLabel = INGREDIENT_CATEGORY_LABELS_NB[ingredient.category];
  // Bilde (ADR 0150): nøklet på fixture-id, samme som detaljsiden. Kategori vises IKKE i kortet
  // (den står allerede som seksjonsoverskrift) – bare navn, ev. alias og bilde.
  const imageUrl = resolveEntityImageUrl(images, "ingredient", ingredient.id);
  return {
    id: ingredient.id,
    slug: ingredient.slug,
    name: ingredient.canonicalName,
    semanticCategory: ingredient.category,
    categoryId,
    ...(aliases.length > 0 ? { alias: aliases.join(", ") } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    // Den semantiske kategorien beholdes i søketeksten (skjult) så man fortsatt kan søke på f.eks. «korn».
    searchText: [ingredient.canonicalName, ...aliases, categoryLabel].join(" ").toLowerCase(),
    ...(unused ? { unused: true } : {}),
  };
}

export default async function IngredientsPage() {
  // Hele katalogen for denne forespørselen (#608): samme liste, id-er, navn og kategorier som søket,
  // ingredienssiden og hullene.
  const ingredients = await loadIngredientCatalogue();

  // «Ikke i bruk»-merking (ADR 0152): kun for admin. Vanlige besøkende får aldri merkingen i markup-en.
  const isAdmin = await isCurrentUserAdmin();
  const usage = isAdmin ? await ingredientUsageByStorage() : null;
  const isUnused = (ingredient: Ingredient): boolean => {
    if (!usage) return false;
    return (usage.get(resolveIngredientStorageId(ingredient.id)) ?? 0) === 0;
  };

  const images = await loadAllEntityImages();

  // Admin-redigerbare matvarekategorier (rent presentasjonslag) + eksplisitte plasseringer. Hver
  // ingrediens' effektive kategori oppløses deterministisk: eksplisitt plassering → standardplassering
  // via semantisk grovkategori → «Annet». Rører aldri den semantiske kategorien eller skåringen.
  const categories = await loadFoodCategories();
  const placements = await loadCategoryPlacements();
  const items: CategorizedIngredient[] = ingredients.map((ingredient) =>
    toCategorized(
      ingredient,
      resolveIngredientCategoryId(ingredient, placements, categories),
      images,
      isUnused(ingredient),
    ),
  );

  // Agent-instruksene er kun for admin-flaten; ikke send dem til vanlige besøkeres HTML.
  const editableCategories: EditableFoodCategory[] = categories
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((category) => ({
      id: category.id,
      name: category.name,
      isProtected: category.isProtected,
      ...(isAdmin && category.agentInstructions !== undefined
        ? { agentInstructions: category.agentInstructions }
        : {}),
    }));

  return (
    <div className="emd-page lx-page lx-page--catalog">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name="ingredient" size={26} />
            Ingredienser
          </h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6 }}>
            Ingrediensene som brukes i oppskriftene våre, med næringsinnhold for hver enkelt.
          </p>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <IngredientCategoryBrowser
          categories={editableCategories}
          ingredients={items}
          isAdmin={isAdmin}
        />
        {isAdmin ? <DeletedIngredients ingredients={await loadDeletedIngredients()} /> : null}
      </div>
    </div>
  );
}
