import type { Metadata } from "next";
import type { Ingredient } from "@etisk-mat/domain";
import { WelfareSourceAnimal } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { NON_NORWEGIAN_DAIRY_IDS } from "@etisk-mat/impact";
import { loadIngredientWelfareSources } from "@/lib/supabase/ingredient-welfare-source";
import { loadPipelineReference } from "@/data/published-recipes";
import { EmptyState, PageHeader } from "../_components/admin-ui";
import {
  WelfareSourceAdmin,
  type AdminWelfareSource,
  type AnimalOption,
  type CorpusItem,
} from "./WelfareSourceAdmin";

export const metadata: Metadata = {
  title: "Kildedyr (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser lagrede kildedyr-klassifiseringer per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

// Kildedyr-klassifisering gjelder KUN animalske ingredienser (speiler `ANIMAL_CATEGORIES` i
// `welfareScoreV1` og server-actionen). En plante ville uansett ikke fått velferdsskår.
const ANIMAL_CATEGORIES: ReadonlySet<Ingredient["category"]> = new Set([
  "kjøtt",
  "fisk_skalldyr",
  "egg",
  "meieri",
]);

// Menneskelige etiketter for kildedyr-vokabularet (ADR 0136/0137/0141). Bygges fra `WelfareSourceAnimal`
// så en ny enum-verdi aldri stilltiende faller ut – den vil vises med sin rå verdi til en etikett legges til.
const ANIMAL_LABELS: Record<WelfareSourceAnimal, string> = {
  melkeku: "Melkeku (kumelk)",
  verpehøne: "Verpehøne (egg)",
  oppdrettslaks: "Oppdrettslaks",
  sau: "Sau",
  lam: "Lam",
  geit: "Geit",
  gris: "Gris (svin)",
  slaktekylling: "Slaktekylling",
};

function animalLabel(animal: string): string {
  return ANIMAL_LABELS[animal as WelfareSourceAnimal] ?? animal;
}

const animalOptions: AnimalOption[] = WelfareSourceAnimal.options.map((value) => ({
  value,
  label: animalLabel(value),
}));

// Kvalifiserte animalske ingredienser (Matvaretabellen + pipeline-utkast) – de eneste som kan
// klassifiseres. Utenlandske meieriprodukter (`NON_NORWEGIAN_DAIRY_IDS`, f.eks. parmesan) er bevisst
// utelatt, som i seed-stien: de norske velferdsrubrikkene gjelder ikke for dem (ADR 0136, Codex P2).
const animalIngredients: Ingredient[] = [
  ...matvaretabellenImport.ingredients,
  ...loadPipelineReference().ingredientDrafts,
].filter(
  (ingredient) =>
    ANIMAL_CATEGORIES.has(ingredient.category) && !NON_NORWEGIAN_DAIRY_IDS.has(ingredient.id),
);

const nameById = new Map<string, string>(
  animalIngredients.map((ingredient) => [ingredient.id, ingredient.canonicalName] as const),
);

function nameFor(id: string): string {
  return nameById.get(id) ?? id;
}

/** Dedupliserer korpuset på vanlig navn og sorterer norsk (jargonfritt søk på navn → id). */
const ingredientCorpus: CorpusItem[] = (() => {
  const byName = new Map<string, CorpusItem>();
  for (const ingredient of animalIngredients) {
    if (!byName.has(ingredient.canonicalName)) {
      byName.set(ingredient.canonicalName, { id: ingredient.id, name: ingredient.canonicalName });
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, "nb"));
})();

export default async function AdminWelfareSourcePage() {
  const stored = await loadIngredientWelfareSources();
  const classifications: AdminWelfareSource[] = stored
    .map((entry) => ({
      ingredientId: entry.ingredientId,
      ingredientName: nameFor(entry.ingredientId),
      sourceAnimal: entry.sourceAnimal,
      animalLabel: animalLabel(entry.sourceAnimal),
      rationale: entry.rationale,
    }))
    .sort((a, b) => a.ingredientName.localeCompare(b.ingredientName, "nb"));

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <PageHeader
        title="Kildedyr for dyrevelferd"
        lede="Dyrevelferd følger dyret ingrediensen kommer fra, ikke hvordan den er bearbeidet – alle kumelkprodukter (melk, fløte, smør, ost …) deler samme melkeku-velferd. Her forteller du hvilket dyr en animalsk ingrediens stammer fra, så den får riktig velferdsvurdering. Selve tallene beregnes automatisk fra en kildebelagt rubrikk for dyret; du velger bare dyret. En ingrediens uten kildedyr står som «Ikke vurdert»."
      />

      {ingredientCorpus.length === 0 ? (
        <div className="mt-8">
          <EmptyState>Ingen animalske ingredienser å vise.</EmptyState>
        </div>
      ) : (
        <WelfareSourceAdmin
          classifications={classifications}
          ingredientCorpus={ingredientCorpus}
          animalOptions={animalOptions}
        />
      )}
    </main>
  );
}
