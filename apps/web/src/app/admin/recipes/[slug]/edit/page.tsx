import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadPublishedPipelineData } from "@/data/published-recipes";
import { publishedRecipes } from "@/lib/recipe-data";
import { applyRecipeOverride } from "@/data/recipe-override";
import { isUnitUsableForLine, resolvableUnitsForLine } from "@/data/recipe-edit-apply";
import { editFactsByIngredientId } from "@/data/recipe-edit-facts";
import { getRecipeOverrideRepository } from "@/lib/supabase/recipe-override";
import { BackLink, Banner, PageHeader } from "../../../_components/admin-ui";
import type { PillTone } from "../../../_components/labels";
import { RecipeEditor, type EditorLine } from "./RecipeEditor";

export const metadata: Metadata = {
  title: "Rediger oppskrift (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser oppskriften (+ ev. overlegg) per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

const STATUS_BANNER: Record<string, { tone: PillTone; text: string }> = {
  ok: { tone: "success", text: "Endringene er lagret og oppskriften er oppdatert." },
  nochange: { tone: "neutral", text: "Ingen endringer å lagre." },
  agent: {
    tone: "warning",
    text: "Minst én endring (f.eks. fjerning av en ingrediens som brukes i et steg) krever agentgjennomgang. Den flyten kobles på snart, så endringen ble ikke lagret ennå.",
  },
  nostore: {
    tone: "warning",
    text: "Databasen er ikke tilgjengelig i dette miljøet – endringen ble ikke lagret.",
  },
  notfound: { tone: "danger", text: "Fant ikke oppskriften." },
  error: { tone: "danger", text: "Klarte ikke å lagre endringen. Prøv igjen." },
};

/** Ingrediensnavn (kanonisk) per id, fra korpuset – for å vise vanlige navn i editoren. */
const nameByIngredientId = new Map<string, string>(
  [...matvaretabellenImport.ingredients, ...loadPublishedPipelineData().ingredientDrafts].map(
    (ingredient) => [ingredient.id, ingredient.canonicalName],
  ),
);

export default async function EditRecipePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const { slug } = await params;
  const { status } = await searchParams;
  const banner = status ? STATUS_BANNER[status] : undefined;

  const bundled = (await publishedRecipes()).find((candidate) => candidate.slug === slug);
  if (!bundled) notFound();

  // Vis (og rediger oppå) den GJELDENDE oppskriften: et eksisterende overlegg er fasit (Codex P2), så
  // tidligere lagrede endringer vises og bygges videre på.
  const overrideRepo = getRecipeOverrideRepository();
  const existing = overrideRepo
    ? await overrideRepo.findByRecipeId(bundled.id).catch(() => null)
    : null;
  const recipe = existing ? applyRecipeOverride(bundled, existing) : bundled;

  // Hvilke linjer brukes i et tilberedningssteg (for å varsle at fjerning krever agentgjennomgang).
  const usedInStep = new Set<number>();
  for (const step of recipe.structuredSteps ?? []) {
    if (step.kind === "gather_ingredients" || step.kind === "gather_equipment") continue;
    for (const ref of step.ingredientRefs) usedInStep.add(ref.recipeIngredientPosition);
  }

  const lines: EditorLine[] = recipe.ingredients.map((line, position) => ({
    position,
    ingredientId: line.ingredientId,
    name: nameByIngredientId.get(line.ingredientId) ?? line.ingredientId,
    displayQuantity: line.displayQuantity,
    displayUnit: line.displayUnit,
    countedUnit: line.countedUnit,
    unspecifiedQuantity: line.unspecifiedQuantity === true,
    usedInStep: usedInStep.has(position),
    // Kun enheter som kan regnes om til masse tilbys (Codex P2). En delenhet-linje låses til delenheten
    // (["stk"] når den er oppløsbar, ellers [] = kan ikke redigeres her ennå).
    resolvableUnits:
      line.countedUnit !== undefined
        ? isUnitUsableForLine("stk", editFactsByIngredientId.get(line.ingredientId) ?? {}, line)
          ? (["stk"] as const).slice()
          : []
        : resolvableUnitsForLine(editFactsByIngredientId.get(line.ingredientId) ?? {}, line),
  }));

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <BackLink href="/admin/recipes">Oppskrifter</BackLink>
      <PageHeader
        title={`Rediger: ${recipe.title}`}
        lede={
          <>
            Endre mengder og måleenheter, eller fjern ingredienser. Skår, næring og pris beregnes
            automatisk på nytt – du kan ikke overstyre skåringen. Endringer som krever agentarbeid
            (ny ingrediens, utstyr, stegtekst) kommer i en senere versjon.
          </>
        }
      />
      {banner ? <Banner tone={banner.tone}>{banner.text}</Banner> : null}
      <RecipeEditor recipeId={recipe.id} slug={slug} lines={lines} />
    </main>
  );
}
