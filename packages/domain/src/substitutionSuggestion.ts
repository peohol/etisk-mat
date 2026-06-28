import { z } from "zod";
import { Confidence, LifecycleStatus } from "./common";
import {
  buildIngredientSubstitution,
  IngredientSubstitution,
  SubstitutionAlternative,
} from "./ingredientSubstitution";

/**
 * Agent-FORESLÅTTE ingrediens-substitusjoner (ADR 0124, oppfølging).
 *
 * En KI-agent kan FORESLÅ linjenivå-substitusjoner for en oppskrift (tekst-tolkning: «hva kan
 * erstatte hva, og hvorfor»). Forslaget er en MODELL-VURDERING – ikke kildefakta – og går gjennom
 * review før det ev. blir en publisert `IngredientSubstitution`. Derfor er denne konvolutten distinkt
 * fra `IngredientSubstitution` (den persisterte, kildebelagte modellen):
 *
 *   - agenten setter IKKE `id`, tidsstempler eller `source` (settes server-side ved review/persistens),
 *   - `status` kan ALDRI være `published` direkte (agent-vurdering, CLAUDE.md prinsipp 1/3/5),
 *   - kun TEKST-tolkning: agenten foreslår hvilken ingrediens som kan bytte hvilken, med valgfritt
 *     kulinarisk `ratio`/`note` og en `rationale`. Ingen deterministiske faktatall (næring/miljø/
 *     dyrevelferd/pris/masse/tetthet) produseres av modellen (prinsipp 9).
 *
 * Dette er KUN datakontrakten for agent-output. Review-/persistensflyten (gjøre et godkjent forslag om
 * til en `IngredientSubstitution`) kommer i en senere slice.
 */

/**
 * Ett agent-foreslått substitusjons-sett for ÉN ingredienslinje. Speiler innholdet i
 * `IngredientSubstitution`, men uten de server-side feltene (id/kilde/tidsstempler).
 */
export const SubstitutionSuggestion = z
  .object({
    /**
     * 0-basert posisjon i `Recipe.ingredients` – linjen forslaget gjelder. Refererer POSISJON, ikke
     * `ingredientId`, av samme grunn som `IngredientSubstitution` (samme ingrediens kan stå på flere
     * linjer).
     */
    recipeIngredientPosition: z.number().int().nonnegative(),
    /** Erstatnings-alternativene, i prioritert rekkefølge. Minst ett. */
    alternatives: z.array(SubstitutionAlternative).min(1),
    /** Kort begrunnelse/kontekst på norsk bokmål, f.eks. «for en plantebasert variant». */
    rationale: z.string().min(1).optional(),
    /** Agentens confidence for nettopp dette forslaget, i [0, 1] (prinsipp 5). */
    confidence: Confidence,
  })
  .superRefine((suggestion, ctx) => {
    // Samme invariant som IngredientSubstitution: et alternativ kan ikke listes flere ganger.
    const seen = new Set<string>();
    suggestion.alternatives.forEach((alternative, index) => {
      if (seen.has(alternative.ingredientId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["alternatives", index, "ingredientId"],
          message: "Samme erstatnings-ingrediens kan ikke oppgis flere ganger.",
        });
      }
      seen.add(alternative.ingredientId);
    });
  });
export type SubstitutionSuggestion = z.infer<typeof SubstitutionSuggestion>;

/**
 * Konvolutten substitusjons-forslags-kjøringen (`substitution_suggestion`) produserer: en liste
 * forslag pluss et livssyklus-forslag for kjøringen. Statusen er en agent-vurdering og kan ALDRI være
 * `published` direkte. Hvert forslag bærer sin egen `confidence` (på linje med den persisterte
 * `IngredientSubstitution`), så konvolutten har ikke en egen run-confidence – den utledes av kalleren.
 */
export const SubstitutionSuggestionResult = z
  .object({
    suggestions: z.array(SubstitutionSuggestion).min(1),
    status: LifecycleStatus.default("needs_review"),
  })
  .superRefine((result, ctx) => {
    if (result.status === "published") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["status"],
        message:
          "Substitusjons-forslag er en agent-vurdering og kan ikke ha status 'published' (bruk 'needs_review').",
      });
    }
    // Hver linje skal ha høyst ett forslags-sett (alternativene samles i ett forslag, ikke spres).
    const seenPositions = new Set<number>();
    result.suggestions.forEach((suggestion, index) => {
      if (seenPositions.has(suggestion.recipeIngredientPosition)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["suggestions", index, "recipeIngredientPosition"],
          message: `Linje ${suggestion.recipeIngredientPosition} har allerede et forslag (samle alternativene i ett).`,
        });
      }
      seenPositions.add(suggestion.recipeIngredientPosition);
    });
  });
export type SubstitutionSuggestionResult = z.infer<typeof SubstitutionSuggestionResult>;

/**
 * Bygger et `SubstitutionSuggestionResult`-skjema BUNDET til oppskriftens faktiske ingredienslinjer
 * OG til korpuset av tillatte erstatninger. `lineIngredientIds[i]` er ingrediens-id-en på linje `i`
 * (i posisjonsrekkefølge); `allowedAlternativeIds` er id-ene agenten har lov å foreslå (korpuset i
 * promptens «Tilgjengelige erstatninger»). Slik kan vi deterministisk avvise tre feilkilder agenten
 * ellers kunne falle i (samme mønster som `recipeStepGenerationSchemaFor`):
 *
 *   - et forslag på en posisjon utenfor oppskriftens linjer (0..n-1),
 *   - et alternativ som er den SAMME ingrediensen som linjen allerede bruker (en ikke-substitusjon), og
 *   - et alternativ utenfor det tillatte korpuset (LLM-output er ikke til å stole på – en oppdiktet
 *     id som `ing-finnes-ikke` har ingen DB-/domene-FK som fanger den senere, så den må avvises her).
 *
 * Når `allowedAlternativeIds` utelates håndheves IKKE korpus-medlemskap (kun posisjon + X→X). Kallere
 * som kjenner korpuset (workflowen) skal alltid oppgi det.
 */
export function substitutionSuggestionSchemaFor(
  lineIngredientIds: readonly string[],
  allowedAlternativeIds?: readonly string[],
) {
  const count = lineIngredientIds.length;
  const allowed = allowedAlternativeIds ? new Set(allowedAlternativeIds) : undefined;
  return SubstitutionSuggestionResult.superRefine((result, ctx) => {
    for (const suggestion of result.suggestions) {
      const position = suggestion.recipeIngredientPosition;
      if (position >= count) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["suggestions"],
          message: `Forslag på linje ${position}, men oppskriften har bare ${count} linjer (gyldig: 0..${count - 1}).`,
        });
        continue;
      }
      const lineIngredientId = lineIngredientIds[position];
      suggestion.alternatives.forEach((alternative, index) => {
        if (alternative.ingredientId === lineIngredientId) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["suggestions", "alternatives", index, "ingredientId"],
            message: `Alternativet '${alternative.ingredientId}' er samme ingrediens som linjen allerede bruker – ikke en substitusjon.`,
          });
        }
        if (allowed && !allowed.has(alternative.ingredientId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["suggestions", "alternatives", index, "ingredientId"],
            message: `Alternativet '${alternative.ingredientId}' er ikke i korpuset av tillatte erstatninger (oppdiktede id-er avvises).`,
          });
        }
      });
    }
  });
}

/**
 * Server-/review-side-kontekst for å gjøre et GODKJENT agent-forslag om til en persisterbar
 * `IngredientSubstitution`. Id-er, tidsstempel og KILDE skal ALDRI komme fra agenten.
 *
 * Arkitektur (ADR 0124): et agent-forslag har INGEN egen kilde – `SourceType` har ingen «modell»-
 * verdi, og prinsipp 1 krever provenance. Derfor er det review-/godkjenningssteget som FESTER en
 * ekte kilde (admin oppgir `sourceTitle`/`sourceUrl`, bygges som `manual_entry`), mens
 * `provenanceRunId` sporer tilbake til agent-kjøringen som foreslo den. Dette er nettopp hvorfor
 * forslag må gjennom review før de blir publiserbart innhold.
 */
export interface BuildSubstitutionFromSuggestionContext {
  id: string;
  /** Oppskriften substitusjonen hører til (settes server-side, ikke fra agenten). */
  recipeId: string;
  /** Kilde-id (SourceMetadata) som genereres server-side. */
  sourceId: string;
  now: string;
  /**
   * Agent-kjøringen som produserte forslaget. PÅKREVD: hele poenget med broen er å garantere
   * sporbarhet fra en agent-foreslått substitusjon tilbake til runen (ellers kunne et forslag
   * persisteres uten run-kobling). Manuelle (ikke-agent) substitusjoner bygges via
   * `buildIngredientSubstitution`, ikke denne.
   */
  provenanceRunId: string;
  /** Kildetittel admin fester ved godkjenning (provenance, prinsipp 1). Påkrevd. */
  sourceTitle: string;
  /** Valgfri http(s)-URL til kilden. */
  sourceUrl?: string;
  /** Overstyrer forslagets confidence ved behov. Default: forslagets egen. */
  confidence?: number;
}

/**
 * Bygger en validert, persisterbar `IngredientSubstitution` fra ett GODKJENT agent-forslag.
 *
 * Delegerer til `buildIngredientSubstitution` (samme validering, http(s)-gate og `manual_entry`-kilde
 * som den manuelle admin-stien), og knytter på `provenanceRunId` slik at substitusjonen er sporbar
 * tilbake til agent-kjøringen. Status settes `draft` og `isExampleData` `false` – den går videre i den
 * vanlige review-/publiseringsflyten. Kaster ved ugyldig input (f.eks. ugyldig kilde-URL).
 */
export function buildSubstitutionFromSuggestion(
  suggestion: SubstitutionSuggestion,
  ctx: BuildSubstitutionFromSuggestionContext,
): IngredientSubstitution {
  const base = buildIngredientSubstitution(
    {
      recipeId: ctx.recipeId,
      recipeIngredientPosition: suggestion.recipeIngredientPosition,
      alternatives: suggestion.alternatives.map((alternative) => ({
        ingredientId: alternative.ingredientId,
        ...(alternative.ratio !== undefined ? { ratio: alternative.ratio } : {}),
        ...(alternative.note !== undefined ? { note: alternative.note } : {}),
      })),
      ...(suggestion.rationale !== undefined ? { rationale: suggestion.rationale } : {}),
      confidence: ctx.confidence ?? suggestion.confidence,
      sourceTitle: ctx.sourceTitle,
      ...(ctx.sourceUrl !== undefined ? { sourceUrl: ctx.sourceUrl } : {}),
    },
    { id: ctx.id, sourceId: ctx.sourceId, now: ctx.now },
  );
  // Knytt på provenance-runen (sporbarhet til agent-kjøringen, alltid satt) og re-valider mot skjemaet.
  return IngredientSubstitution.parse({
    ...base,
    provenanceRunId: ctx.provenanceRunId,
  });
}
