import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

export interface RecipeDedupExistingRecipe {
  recipeId: string;
  title: string;
  /** Kanoniske ingrediensnavn (uten mengder). */
  ingredientNames: string[];
}

export interface RecipeDedupContext {
  candidateTitle: string;
  /** Kandidatens ingrediensnavn (uten mengder). */
  candidateIngredientNames: string[];
  candidateCategory?: string;
  /** Sammenligningskandidater hentet via navne-/ingrediensoverlapp (forfilteret). */
  existing: RecipeDedupExistingRecipe[];
}

/**
 * Semantisk dedup-prompt (ADR 0052 steg 7): «er dette samme rett som en vi har?»
 * Policy fra repo-eier: LAV terskel for å forkaste nesten-duplikater. Bygger kun tekst.
 */
export function recipeDedupPrompt(ctx: RecipeDedupContext): string {
  const existingLines = ctx.existing.map(
    (recipe) =>
      `- ${recipe.recipeId}: «${recipe.title}» (ingredienser: ${recipe.ingredientNames.join(", ")})`,
  );
  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.recipeDedup})`,
    "Du vurderer om en oppskriftskandidat er SAMME RETT som en eksisterende oppskrift,",
    "og produserer JSON som validerer mot RecipeDedupDecision-skjemaet i @etisk-mat/domain.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "- HA LAV TERSKEL FOR Å FORKASTE: vi vil heller ha færre, unike oppskrifter enn mange nesten",
    "  like. Er du i tvil mellom unique og duplicate, velg duplicate.",
    "- Samme rett betyr: likt eller synonymt navn, i hovedsak samme ingredienser, og relativt likt",
    "  format/tilberedning. Små variasjoner (én ingrediens mer/mindre, litt andre mengder, annet",
    "  utstyr) gjør IKKE retten unik.",
    "- Genuint ulike retter med likt navn (f.eks. to helt forskjellige «gryter») er unique.",
    "- duplicateOfRecipeId MÅ være en av id-ene i listen under – aldri en annen.",
    "- Bruk needs_review kun når du genuint ikke kan avgjøre det.",
    "",
    "## Utdata",
    "Returner KUN ett JSON-objekt med feltene:",
    '  "decision" ("unique" | "duplicate" | "needs_review"),',
    '  "duplicateOfRecipeId" (påkrevd ved duplicate; en id fra listen under),',
    '  "reasoning" (kort begrunnelse på norsk bokmål),',
    '  "confidence" (tall mellom 0 og 1).',
    "",
    `## Kandidat\nTittel: ${ctx.candidateTitle}`,
    `Ingredienser: ${ctx.candidateIngredientNames.join(", ")}`,
    ...(ctx.candidateCategory ? [`Kategori: ${ctx.candidateCategory}`] : []),
    "",
    "## Eksisterende oppskrifter (sammenligningsgrunnlag)",
    ...(existingLines.length ? existingLines : ["(ingen sammenligningskandidater funnet)"]),
  ].join("\n");
}
