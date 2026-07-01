import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { Ingredient, RecipeOverrideAuditEntry } from "@etisk-mat/domain";
import { planOverrideUndo } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadPipelineReference } from "@/data/published-recipes";
import { publishedRecipes } from "@/lib/recipe-data";
import { applyRecipeOverride } from "@/data/recipe-override";
import {
  isUnitUsableForLine,
  resolvableUnitsForLine,
  resolvableUnitsForNewLine,
} from "@/data/recipe-edit-apply";
import { editFactsByIngredientId } from "@/data/recipe-edit-facts";
import { getRecipeOverrideRepository } from "@/lib/supabase/recipe-override";
import { loadOverrideAuditForRecipe } from "@/lib/supabase/recipe-override-audit";
import { BackLink, Banner, PageHeader } from "../../../_components/admin-ui";
import { ConfirmSubmitButton } from "../../../_components/ConfirmSubmitButton";
import type { PillTone } from "../../../_components/labels";
import { undoRecipeOverride } from "./actions";
import { RecipeEditor, type AddCorpusItem, type EditorLine } from "./RecipeEditor";

export const metadata: Metadata = {
  title: "Rediger oppskrift (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser oppskriften (+ ev. overlegg) per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

const STATUS_BANNER: Record<string, { tone: PillTone; text: string }> = {
  ok: { tone: "success", text: "Endringene er lagret og oppskriften er oppdatert." },
  nochange: { tone: "neutral", text: "Ingen endringer å lagre." },
  queued: {
    tone: "success",
    text: "Endringene er sendt til agentene for gjennomgang (ny ingrediens hentes inn kildebelagt, utstyr/stegtekst språkvaskes). Oppskriften oppdateres når pipelinen har behandlet dem.",
  },
  agent: {
    tone: "warning",
    text: "Endringen krever agentgjennomgang, men kunne ikke sendes videre akkurat nå. Prøv igjen.",
  },
  nostore: {
    tone: "warning",
    text: "Databasen er ikke tilgjengelig i dette miljøet – endringen ble ikke lagret.",
  },
  notfound: { tone: "danger", text: "Fant ikke oppskriften." },
  error: { tone: "danger", text: "Klarte ikke å lagre endringen. Prøv igjen." },
  undone: { tone: "success", text: "Den siste endringen er angret og oppskriften er gjenopprettet." },
  noundo: { tone: "neutral", text: "Det er ingen endring å angre." },
};

/** Formaterer et tidspunkt til kort norsk dato + klokkeslett. */
const AUDIT_TIME = new Intl.DateTimeFormat("nb-NO", { dateStyle: "short", timeStyle: "short" });

/** Kort, menneskelesbar beskrivelse av en audit-hendelse (norsk bokmål). */
function describeAuditEntry(entry: RecipeOverrideAuditEntry): { label: string; detail: string } {
  if (entry.event === "undone") {
    return {
      label: "Angret",
      detail: entry.previousIngredients
        ? `tilbake til ${entry.previousIngredients.length} ingredienser`
        : "tilbake til original-versjonen",
    };
  }
  return {
    label: "Lagret",
    detail: entry.previousIngredients
      ? `${entry.ingredients.length} ingredienser (fra ${entry.previousIngredients.length})`
      : `${entry.ingredients.length} ingredienser`,
  };
}

// Hele korpuset (Matvaretabellen + pipeline-utkast): navneoppslag + søkbar «legg til»-liste.
const corpusIngredients: Ingredient[] = [
  ...matvaretabellenImport.ingredients,
  ...loadPipelineReference().ingredientDrafts,
];

/** Ingrediensnavn (kanonisk) per id, fra korpuset – for å vise vanlige navn i editoren. */
const nameByIngredientId = new Map<string, string>(
  corpusIngredients.map((ingredient) => [ingredient.id, ingredient.canonicalName]),
);

/**
 * Søkbart korpus for «legg til ingrediens» (slice 4b): deduplisert på vanlig navn, norsk-sortert, med de
 * visningsenhetene som er oppløsbare til masse for en NY linje. Bare kjente korpus-ingredienser med minst
 * én oppløselig enhet tilbys (g er alltid oppløsbar), så et tillegg havner i det umiddelbare sporet.
 */
const addCorpus: AddCorpusItem[] = (() => {
  const byName = new Map<string, AddCorpusItem>();
  for (const ingredient of corpusIngredients) {
    if (byName.has(ingredient.canonicalName)) continue;
    const units = resolvableUnitsForNewLine(editFactsByIngredientId.get(ingredient.id) ?? {});
    if (units.length === 0) continue;
    byName.set(ingredient.canonicalName, {
      id: ingredient.id,
      name: ingredient.canonicalName,
      resolvableUnits: units,
    });
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, "nb"));
})();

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

  // Audit-historikk (ADR 0132 slice 6): nyeste først, + om siste endring TRYGT kan angres (staleness-
  // vakt: nyeste applied-snapshot må matche det gjeldende overlegget, Codex P2).
  const auditEntries = await loadOverrideAuditForRecipe(bundled.id);
  const canUndo = planOverrideUndo(auditEntries, existing?.ingredients ?? null) !== null;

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
            Endre mengder og måleenheter, fjern eller legg til ingredienser, endre utstyr eller skriv
            om fremgangsmåten. Skår, næring og pris beregnes automatisk på nytt – du kan ikke overstyre
            skåringen. Enkle endringer lagres med én gang; endringer som krever agentarbeid (ny
            ingrediens som må hentes inn, utstyr eller stegtekst) sendes videre til agentene.
          </>
        }
      />
      {banner ? <Banner tone={banner.tone}>{banner.text}</Banner> : null}
      <RecipeEditor
        recipeId={recipe.id}
        slug={slug}
        lines={lines}
        addCorpus={addCorpus}
        equipment={recipe.equipment}
        steps={recipe.steps}
      />

      {auditEntries.length > 0 ? (
        <section className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-gray-900">Endringshistorikk</h2>
            {canUndo ? (
              <form action={undoRecipeOverride}>
                <input type="hidden" name="recipeId" value={recipe.id} />
                <input type="hidden" name="slug" value={slug} />
                <ConfirmSubmitButton
                  confirmText="Angre den siste endringen? Oppskriften gjenopprettes til forrige versjon."
                  className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-50"
                >
                  Angre siste endring
                </ConfirmSubmitButton>
              </form>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-gray-600">
            Kun de umiddelbare endringene (mengde/enhet, fjerning, tillegg av kjent ingrediens). Endringer
            som er sendt til agentene spores i pipeline-innboksen.
          </p>
          <ul className="mt-3 divide-y divide-gray-100">
            {auditEntries.map((entry) => {
              const described = describeAuditEntry(entry);
              return (
                <li key={entry.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 text-sm">
                  <span
                    className={`font-medium ${
                      entry.event === "undone" ? "text-amber-700" : "text-gray-900"
                    }`}
                  >
                    {described.label}
                  </span>
                  <span className="text-gray-600">{described.detail}</span>
                  <span className="ml-auto text-gray-500">
                    {AUDIT_TIME.format(new Date(entry.recordedAt))}
                    {entry.updatedBy ? ` · ${entry.updatedBy}` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
