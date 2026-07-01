import { z } from "zod";
import { Confidence, Id, LifecycleStatus } from "./common";
import { IngredientGapDimension } from "./ingredientGapHint";

/**
 * Agent-FORESLÅTT kilde-oppslag for å fylle et ingrediens-hull (ADR 0147, oppfølging til «fyll hull»-
 * flyten, Fase 5 / PR #437).
 *
 * Systemet kjenner deterministisk hvilke dimensjoner (næring/miljø/dyrevelferd/pris) som mangler data
 * for en ingrediens, og admin har knyttet et hint (kommentar/kilde-lenke) til hullet. En KI-agent gjør
 * så ÉN ren tekst-tolkning: den velger OPPSLAGSNØKKELEN (`lookupKey`) den deterministiske innhentingen
 * skal bruke mot dimensjonens godkjente kilde – f.eks. det norske søkenavnet i Matvaretabellen/Kassalapp,
 * P&N-produktet for miljø, eller kildedyret for velferd.
 *
 * VIKTIG (prinsipp 9): agenten velger BARE oppslaget/kilden. Selve tallet (næringsverdi, kg CO₂e, kr/kg,
 * velferds-skår) er deterministisk og produseres ALDRI av modellen – det hentes av innhentings-koden mot
 * en godkjent kilde/snapshot. Agenten crawler heller aldri admins kilde-lenke selv (ADR 0051); den er en
 * tolknings-pekepinn, ikke en faktakilde.
 *
 * Klarer ikke agenten å utlede en trygg oppslagsnøkkel fra hintet, settes `lookupKey = null` («usikker»):
 * ingenting hentes, og hullet forblir til admin (som `sourceAnimal = null` i ADR 0135/0138).
 */
export const GapFillSuggestion = z.object({
  /** Ingrediensen hullet gjelder (korpus- eller pipeline-utkast-id). */
  ingredientId: Id,
  /** Dimensjonen hullet gjelder (samme vokabular som hint-køen og `missing_*`-detektorene). */
  dimension: IngredientGapDimension,
  /**
   * Oppslagsnøkkelen den deterministiske innhentingen skal bruke mot dimensjonens godkjente kilde
   * (søkenavn / P&N-produkt / kildedyr), eller `null` når agenten ikke trygt kan utlede en fra hintet
   * («usikker»). Ren tekst-tolkning – aldri et faktatall. Workflow-laget validerer nøkkelen per
   * dimensjon (f.eks. at velferds-nøkkelen er et kjent kildedyr) før den deterministiske innhentingen.
   */
  lookupKey: z.string().min(1).nullable(),
  /** Kort begrunnelse for oppslags-/kilde-valget på norsk bokmål (påkrevd, også ved «usikker»). */
  rationale: z.string().min(1),
  /** Agentens confidence for nettopp dette oppslaget, i [0, 1] (prinsipp 5). */
  confidence: Confidence,
});
export type GapFillSuggestion = z.infer<typeof GapFillSuggestion>;

/**
 * Konvolutten en gap-fill-kjøring (`gap_fill_suggestion`) produserer: ÉTT kilde-oppslag for ÉTT hull,
 * pluss et livssyklus-forslag for kjøringen. Statusen er en agent-vurdering og kan ALDRI være
 * `published` direkte – et godkjent forslag blir et kildebelagt `enter_data`-bevis (ADR 0113) via
 * review, ikke automatisk.
 */
export const GapFillSuggestionResult = z
  .object({
    suggestion: GapFillSuggestion,
    status: LifecycleStatus.default("needs_review"),
  })
  .superRefine((result, ctx) => {
    if (result.status === "published") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["status"],
        message:
          "Gap-fill-forslag er en agent-vurdering og kan ikke ha status 'published' (bruk 'needs_review').",
      });
    }
  });
export type GapFillSuggestionResult = z.infer<typeof GapFillSuggestionResult>;

/**
 * Bygger et `GapFillSuggestionResult`-skjema BUNDET til hullet vi spurte om (ingrediens + dimensjon),
 * slik at en agent ikke kan foreslå et oppslag for en ANNEN ingrediens eller dimensjon enn den vi ba
 * om (samme mønster som `welfareSourceSuggestionSchemaFor`). Modell-output er ikke til å stole på
 * (prinsipp 3/9), så bindingen håndheves deterministisk.
 */
export function gapFillSuggestionSchemaFor(
  expectedIngredientId: string,
  expectedDimension: z.infer<typeof IngredientGapDimension>,
) {
  return GapFillSuggestionResult.superRefine((result, ctx) => {
    if (result.suggestion.ingredientId !== expectedIngredientId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["suggestion", "ingredientId"],
        message: `Forslaget gjelder '${result.suggestion.ingredientId}', men vi ba om '${expectedIngredientId}'.`,
      });
    }
    if (result.suggestion.dimension !== expectedDimension) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["suggestion", "dimension"],
        message: `Forslaget gjelder dimensjonen '${result.suggestion.dimension}', men vi ba om '${expectedDimension}'.`,
      });
    }
  });
}
