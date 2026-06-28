import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

export interface CanonicalIngredientCandidate {
  /** Id til en eksisterende kanonisk ingrediens. */
  id: string;
  /** Kanonisk navn på norsk bokmål. */
  canonicalName: string;
  /** Kjente aliaser/synonymer for kandidaten. */
  aliases?: string[];
}

export interface IngredientCanonicalizationContext {
  /** Den normaliserte ingrediensreferansen som skal kanoniseres (f.eks. "vårløk"). */
  ingredientReference: string;
  /** Eksisterende kanoniske ingredienser å vurdere match mot. Tom liste = ingen kandidater. */
  candidates: CanonicalIngredientCandidate[];
  /** Laveste mergeConfidence som tillater automatisk match (ellers må avgjørelsen være needs_review). */
  minMergeConfidence: number;
}

/**
 * Placeholder-prompt for kanoniserings-agenten. Gjør INGEN API-kall – returnerer kun prompt-teksten.
 *
 * Agenten skal koble en ingrediensreferanse til en eksisterende kanonisk ingrediens, foreslå en ny,
 * eller be om review. Den får IKKE merge aggressivt: under terskelen skal avgjørelsen være needs_review.
 * Output skal validere mot IngredientCanonicalization-skjemaet i @etisk-mat/domain.
 */
export function ingredientCanonicalizationPrompt(ctx: IngredientCanonicalizationContext): string {
  const candidates =
    ctx.candidates.length > 0
      ? ctx.candidates
          .map((c) => {
            const aliases =
              c.aliases && c.aliases.length > 0 ? ` (aliaser: ${c.aliases.join(", ")})` : "";
            return `- ${c.id}: ${c.canonicalName}${aliases}`;
          })
          .join("\n")
      : "- (ingen eksisterende kandidater – vurder create_new eller needs_review)";

  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.ingredientCanonicalization})`,
    "Kanonisér ingrediensreferansen: knytt den til en eksisterende kanonisk ingrediens (match_existing),",
    "foreslå en ny (create_new), eller be om manuell review (needs_review).",
    "Produser JSON som validerer mot IngredientCanonicalization-skjemaet i @etisk-mat/domain.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "- Skill mellom råvare, bearbeidet variant og produktform, og mellom art og tilberedningstilstand når det er ernæringsmessig/funksjonelt viktig.",
    "- Opprett aliaser kun for reelle stavemåter, språkvarianter og synonymer – ikke gjetting.",
    `- Foreta ALDRI aggressiv merge: 'match_existing' krever mergeConfidence >= ${ctx.minMergeConfidence}. Under terskelen: bruk 'needs_review'.`,
    "- Eksempler som normalt slås sammen: vårløk/spring onion/scallion, korianderblad/cilantro, aubergine/eggplant. Eksempler som IKKE skal slås sammen: chiliflak vs. chilipulver.",
    "- Begrunn avgjørelsen kort i mergeReason, og sett reviewFlags ved tvil om identitet.",
    "",
    `## Ingrediensreferanse\n${ctx.ingredientReference}`,
    "",
    `## Eksisterende kanoniske kandidater\n${candidates}`,
  ].join("\n");
}
