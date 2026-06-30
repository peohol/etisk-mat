import { z } from "zod";
import { Confidence, Id, LifecycleStatus } from "./common";
import { IngredientWelfareSource, WelfareSourceAnimal } from "./welfareSource";

/**
 * Agent-FORESLÅTT kildedyr-klassifisering (ADR 0138, oppfølging til ADR 0136/0137).
 *
 * En KI-agent kan klassifisere HVILKET dyr en ingrediens stammer fra (ren tekst-tolkning: «matfløte er
 * et kumelkprodukt», «fenalår er sauekjøtt»). Klassifiseringen velger bare hvilken velferdsrubrikk som
 * gjelder – velferdstallene er fortsatt DETERMINISTISKE (prinsipp 9) og produseres aldri av modellen.
 *
 * Forslaget er en MODELL-VURDERING. Derfor er denne konvolutten distinkt fra `IngredientWelfareSource`
 * (den persisterte modellen):
 *   - agenten setter IKKE id/tidsstempler/kilde,
 *   - `status` kan ALDRI være `published` direkte,
 *   - agenten foreslår KUN et kildedyr fra `WelfareSourceAnimal`-vokabularet, ELLER `null` («usikker»)
 *     når opphavet er tvetydig (f.eks. «ost» uten dyreslag, eller importvarer). Oppdiktede dyr avvises
 *     deterministisk av Zod-enumet.
 *
 * Når `sourceAnimal` er `null` skal INGEN velferd innhentes automatisk – ingrediensen forblir «Ikke
 * vurdert» (ADR 0135) og går til admin-review (`missing_welfare`). Bare et entydig, rubrikk-dekt dyr
 * auto-innhentes.
 */
export const WelfareSourceSuggestion = z.object({
  /** Ingrediensen som klassifiseres (korpus- eller pipeline-utkast-id). */
  ingredientId: Id,
  /**
   * Det foreslåtte kildedyret, eller `null` når opphavet er tvetydig/ukjent («usikker»). Bundet til
   * `WelfareSourceAnimal`, så et oppdiktet eller ikke-rubrikk-dekt dyr (gris/slaktekylling) avvises.
   */
  sourceAnimal: WelfareSourceAnimal.nullable(),
  /** Kort begrunnelse for vurderingen på norsk bokmål (påkrevd, også ved «usikker»). */
  rationale: z.string().min(1),
  /** Agentens confidence for nettopp denne klassifiseringen, i [0, 1] (prinsipp 5). */
  confidence: Confidence,
});
export type WelfareSourceSuggestion = z.infer<typeof WelfareSourceSuggestion>;

/**
 * Konvolutten kildedyr-klassifiseringskjøringen (`welfare_source_classification`) produserer: ÉN
 * klassifisering for ÉN ingrediens, pluss et livssyklus-forslag for kjøringen. Statusen er en
 * agent-vurdering og kan ALDRI være `published` direkte.
 */
export const WelfareSourceSuggestionResult = z
  .object({
    suggestion: WelfareSourceSuggestion,
    status: LifecycleStatus.default("needs_review"),
  })
  .superRefine((result, ctx) => {
    if (result.status === "published") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["status"],
        message:
          "Kildedyr-klassifisering er en agent-vurdering og kan ikke ha status 'published' (bruk 'needs_review').",
      });
    }
  });
export type WelfareSourceSuggestionResult = z.infer<typeof WelfareSourceSuggestionResult>;

/**
 * Bygger et `WelfareSourceSuggestionResult`-skjema BUNDET til ingrediensen som klassifiseres, slik at
 * en agent ikke kan klassifisere en ANNEN ingrediens enn den vi spurte om (samme mønster som
 * `substitutionSuggestionSchemaFor`). Et oppdiktet dyr avvises allerede av `WelfareSourceAnimal`-enumet.
 */
export function welfareSourceSuggestionSchemaFor(expectedIngredientId: string) {
  return WelfareSourceSuggestionResult.superRefine((result, ctx) => {
    if (result.suggestion.ingredientId !== expectedIngredientId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["suggestion", "ingredientId"],
        message: `Forslaget gjelder '${result.suggestion.ingredientId}', men vi ba om '${expectedIngredientId}'.`,
      });
    }
  });
}

/**
 * Server-/review-side-kontekst for å gjøre et GODKJENT agent-forslag om til en persisterbar
 * `IngredientWelfareSource`. Knytter på `provenanceRunId` for sporbarhet til agent-kjøringen.
 */
export interface BuildWelfareSourceFromSuggestionContext {
  /**
   * Agent-kjøringen som produserte forslaget. PÅKREVD: hele poenget med broen er å garantere
   * sporbarhet fra en agent-foreslått klassifisering tilbake til runen. Manuelle (ikke-agent)
   * klassifiseringer bygges direkte som `IngredientWelfareSource`, ikke via denne.
   */
  provenanceRunId: string;
}

/**
 * Bygger en validert, persisterbar `IngredientWelfareSource` fra ETT GODKJENT agent-forslag.
 *
 * Kaster når forslaget er «usikker» (`sourceAnimal === null`): et tvetydig opphav skal ALDRI gi en
 * automatisk velferdsklassifisering – ingrediensen forblir «Ikke vurdert» (ADR 0135) og går til
 * admin-review. Velferdstallene produseres deterministisk fra rubrikken senere (prinsipp 9); denne
 * broen fester bare HVILKET dyr som gjelder.
 */
export function buildWelfareSourceFromSuggestion(
  suggestion: WelfareSourceSuggestion,
  ctx: BuildWelfareSourceFromSuggestionContext,
): IngredientWelfareSource {
  if (suggestion.sourceAnimal === null) {
    throw new Error(
      "Kan ikke bygge IngredientWelfareSource fra et «usikker»-forslag (sourceAnimal er null). " +
        "Tvetydig opphav skal til admin-review (missing_welfare), ikke auto-innhentes (ADR 0135/0138).",
    );
  }
  return IngredientWelfareSource.parse({
    ingredientId: suggestion.ingredientId,
    sourceAnimal: suggestion.sourceAnimal,
    rationale: suggestion.rationale,
    provenanceRunId: ctx.provenanceRunId,
  });
}
