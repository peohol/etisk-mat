import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";
import type { CanonicalIngredientCandidate } from "./ingredientCanonicalization";

/** Én ingrediensreferanse fra oppskriftsutkastet som skal kanoniseres. */
export interface RecipeCanonicalizationReference {
  /** ingredientId slik den står i oppskriftsutkastet (f.eks. "ing-vegansk-kjottdeig"). */
  recipeIngredientId: string;
  /** Kildens ingredienslinjer som svarer til referansen (kontekst for identiteten). */
  sourceLines: string[];
}

export interface RecipeCanonicalizationContext {
  /** ALLE distinkte ingrediensreferanser i oppskriften – én avgjørelse kreves per referanse. */
  references: RecipeCanonicalizationReference[];
  /** Eksisterende kanoniske ingredienser å vurdere match mot. Tom liste = ingen kandidater. */
  candidates: CanonicalIngredientCandidate[];
  /** Laveste mergeConfidence som tillater automatisk match (ellers needs_review). */
  minMergeConfidence: number;
}

/**
 * Batch-kanonisering for én oppskrift (ADR 0052 steg 8 / ADR 0056): alle ingrediensreferansene
 * vurderes i ÉN kjøring mot samme kandidatliste – sparer tokens og rundturer i Routine-
 * fil-håndtrykket sammenlignet med én kjøring per ingrediens. Gjør INGEN API-kall.
 */
export function recipeCanonicalizationPrompt(ctx: RecipeCanonicalizationContext): string {
  const references = ctx.references
    .map((reference) => {
      const lines =
        reference.sourceLines.length > 0
          ? ` — kildelinjer: ${reference.sourceLines.map((line) => `«${line}»`).join(", ")}`
          : "";
      return `- ${reference.recipeIngredientId}${lines}`;
    })
    .join("\n");
  const candidates =
    ctx.candidates.length > 0
      ? ctx.candidates
          .map((candidate) => {
            const aliases =
              candidate.aliases && candidate.aliases.length > 0
                ? ` (aliaser: ${candidate.aliases.join(", ")})`
                : "";
            return `- ${candidate.id}: ${candidate.canonicalName}${aliases}`;
          })
          .join("\n")
      : "- (ingen eksisterende kandidater – vurder create_new eller needs_review)";

  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.recipeCanonicalization})`,
    "Kanonisér ALLE ingrediensreferansene i en oppskrift: knytt hver referanse til en eksisterende",
    "kanonisk ingrediens (match_existing), foreslå en ny (create_new), eller be om manuell review",
    "(needs_review). Produser JSON som validerer mot RecipeCanonicalizationResult-skjemaet i",
    "@etisk-mat/domain.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "- Skill mellom råvare, bearbeidet variant og produktform, og mellom art og tilberedningstilstand når det er ernæringsmessig/funksjonelt viktig.",
    "- Opprett aliaser kun for reelle stavemåter, språkvarianter og synonymer – ikke gjetting.",
    `- Foreta ALDRI aggressiv merge: 'match_existing' krever mergeConfidence >= ${ctx.minMergeConfidence} og at canonicalIngredientId er en av kandidat-id-ene under. Under terskelen: bruk 'needs_review'.`,
    "- Eksempler som normalt slås sammen: vårløk/spring onion/scallion, korianderblad/cilantro, aubergine/eggplant. Eksempler som IKKE skal slås sammen: chiliflak vs. chilipulver.",
    "- Ved 'create_new': oppgi proposedNameNb (kanonisk navn på bokmål, liten forbokstav er greit) og minst én kategori.",
    "- Begrunn hver avgjørelse kort i mergeReason, og sett reviewFlags ved tvil om identitet.",
    "",
    "## Utdata",
    'Returner KUN ett JSON-objekt: {"decisions": [...]} med NØYAKTIG én avgjørelse per referanse',
    "under (samme recipeIngredientId, ingen utelatt, ingen ekstra). Hver avgjørelse har feltene:",
    '  "recipeIngredientId", "decision" ("match_existing" | "create_new" | "needs_review"),',
    '  "canonicalIngredientId" (påkrevd ved match_existing; en kandidat-id fra listen under),',
    '  "proposedNameNb" (påkrevd ved create_new), "categories" (minst én ved create_new; tillatte:',
    "  korn, grønnsak, frukt, belgfrukt, nøtter_frø, meieri, kjøtt, fisk_skalldyr, egg, fett_olje,",
    '  krydder_urter, annet), "aliasesToAdd" (valgfri), "stateNormalization" (valgfri),',
    '  "mergeConfidence" (tall i [0, 1]), "mergeReason" (kort, bokmål), "reviewFlags" (valgfri).',
    "",
    `## Ingrediensreferanser som skal kanoniseres\n${references}`,
    "",
    `## Eksisterende kanoniske kandidater\n${candidates}`,
  ].join("\n");
}
