import { z } from "zod";
import { Id } from "./common";
import { MinuteRange } from "./recipeMenuFacts";
import { DisplayUnit } from "./units";

/**
 * Strukturert oppskriftssteg for den veiledede matlagingsmodusen («presentasjonsmodus»).
 *
 * Bakgrunn: `Recipe.steps` er i dag fri tekst (`string[]`). Den veiledede modusen trenger
 * MASKINLESBARE steg slik at vi kan kjøre mise en place, vise utstyr, og kjøre flere parallelle
 * timere. Dette skjemaet definerer kontrakten for ETT slikt steg. Se ADR 0026 og
 * `docs/product/guided-cooking-mode.md`.
 *
 * VIKTIG (v1, denne PR-en): dette er KUN datakontrakten. Steg er ikke knyttet til `Recipe` ennå,
 * ikke persistert, og ikke agent-generert. `text` er alltid påkrevd og er fallback for visning, slik
 * at den fulle oppskriften kan utledes fra de strukturerte stegene senere.
 */

/** Hva slags steg dette er. Styrer gruppering (mise en place først) og visning i presentasjonsmodus. */
export const StepKind = z.enum([
  "preheat", // Forvarm ovn/utstyr (settes tidlig nok til å være klart i tide).
  "gather_ingredients", // Finn fram ingredienser.
  "gather_equipment", // Finn fram utstyr (panner, boller, målebeger, vekt, beholdere).
  "prep", // Klargjøring: kutte, skrelle, rive.
  "measure", // Måle/veie opp en mengde.
  "combine", // Blande/tilsette.
  "cook", // Steke/koke på komfyr.
  "bake", // Steke i ovn.
  "wait", // Vente (heving, hvile uten aktiv handling).
  "rest", // La retten hvile etter tilberedning.
  "serve", // Anrette/servere.
  "note", // Generelt tips/merknad.
]);
export type StepKind = z.infer<typeof StepKind>;

/**
 * De tre FASENE strukturerte instruksjonssteg grupperes i for visning (ADR 0104) – og rekkefølgen i
 * dette arrayet ER fase-rekkefølgen (Forberedelser → Tilbereding → Servering). «Finn fram»-stegene
 * (`gather_ingredients`/`gather_equipment`) hører til EGNE seksjoner og inngår bevisst ikke i noen fase.
 *
 * Kanonisk her i domenet slik at både den faseinndelte visningen (RecipeDetail) og den deterministiske
 * `prep_cook_inconsistency`-deteksjonen (reviewIssueDetection) bruker NØYAKTIG samme inndeling – ellers
 * ville en detektor kunne flagge noe visningen ikke ville feilplassert, eller motsatt.
 */
export const STEP_PHASES = [
  { title: "Forberedelser", kinds: ["preheat", "prep", "measure"] },
  { title: "Tilbereding", kinds: ["combine", "cook", "bake", "wait", "rest", "note"] },
  { title: "Servering", kinds: ["serve"] },
] as const satisfies readonly { title: string; kinds: readonly StepKind[] }[];

/** Fasetittelen et steg vises under, eller `undefined` for «finn fram»-stegene (egne seksjoner). */
export function stepKindPhaseTitle(kind: StepKind): string | undefined {
  return STEP_PHASES.find((phase) => (phase.kinds as readonly StepKind[]).includes(kind))?.title;
}

/**
 * 0-basert fase-rang for et steg (Forberedelser=0, Tilbereding=1, Servering=2), eller `undefined` for
 * «finn fram»-stegene. Lar deteksjonen sammenligne om et steg står TIDLIGERE i fasene enn et steg som
 * allerede er passert i sekvensen.
 */
export function stepKindPhaseRank(kind: StepKind): number | undefined {
  const index = STEP_PHASES.findIndex((phase) =>
    (phase.kinds as readonly StepKind[]).includes(kind),
  );
  return index === -1 ? undefined : index;
}

/**
 * Valgfri timer for et steg. Flere steg kan ha timer; presentasjonsmodus kjører dem PARALLELT.
 * `label` vises i timer-stripa (f.eks. «Løk – steking»). `optional` lar brukeren droppe timeren.
 */
export const StepTimer = z.object({
  durationSeconds: z.number().int().positive(),
  label: z.string().min(1),
  optional: z.boolean().default(true),
});
export type StepTimer = z.infer<typeof StepTimer>;

/**
 * Referanse fra et steg til en INGREDIENSLINJE i oppskriften, med valgfri mengde for steg som ber om
 * en spesifikk mengde (oppmåling/veiing).
 *
 * Vi refererer linjens POSISJON, ikke `ingredientId`: `Recipe.ingredients` er en ordnet liste, og DB-
 * nøkkelen for `recipe_ingredients` er `(recipe_id, position)`. Samme ingrediens kan derfor forekomme
 * på flere linjer (f.eks. olje til steking OG til dressing) – da må et steg vite NØYAKTIG hvilken linje
 * det gjelder for å skalere/vise riktig mengde. Selve ingrediensen utledes fra
 * `recipe.ingredients[recipeIngredientPosition]`.
 *
 * Konsistens: mengde og enhet oppgis sammen eller ikke i det hele tatt.
 */
export const StepIngredientRef = z
  .object({
    /** 0-basert posisjon i `Recipe.ingredients` (= DB-nøkkelen `(recipe_id, position)`). */
    recipeIngredientPosition: z.number().int().nonnegative(),
    displayQuantity: z.number().positive().optional(),
    displayUnit: DisplayUnit.optional(),
    /** Tilberedningsnotat for denne ingrediensen i dette steget, f.eks. «finhakket». */
    note: z.string().min(1).optional(),
  })
  .refine((ref) => (ref.displayQuantity === undefined) === (ref.displayUnit === undefined), {
    message: "displayQuantity og displayUnit må oppgis sammen (eller ingen av dem).",
  });
export type StepIngredientRef = z.infer<typeof StepIngredientRef>;

/**
 * En NAVNGITT mellomlagringsbeholder (mise en place) et forberedelsessteg fyller, og et senere
 * tilberedingssteg henter fra – jf. beholder-reglene R1–R11 (ADR 0052) og `guided-cooking-mode.md`.
 *
 * Poenget er KONSISTENS på tvers av seksjonene: forberedelsen «Hakk løken og ha den i løkbollen»
 * INNFØRER beholderen `{ id: "lokbolle", label: "løkbolle" }`, og tilberedingen «tilsett innholdet i
 * løkbollen» refererer SAMME beholder via `id`. Etiketten defineres ÉN gang (der beholderen innføres),
 * så visningen aldri kan vise to ulike navn for samme beholder. Beholder-id-en er stabil innenfor
 * ETT stegsett (én oppskrift), på linje med `recipeIngredientPosition`.
 */
export const RecipeStepContainer = z.object({
  /** Stabil id innenfor oppskriftens stegsett (koblingen mellom innføring og bruk). */
  id: Id,
  /** Brukerrettet beholdernavn på norsk bokmål, f.eks. «løkbolle», «krydderskål». Defineres her ÉN gang. */
  label: z.string().min(1),
});
export type RecipeStepContainer = z.infer<typeof RecipeStepContainer>;

/**
 * Det appen trenger for å bruke ventetiden godt (ADR 20270101-6wx4). Et anslag fra agenten, aldri en opplysning fra
 * kilden. Selve ventetiden står ikke her: den er nedtellingen på steget, eller den kokken setter selv.
 */
export const StepFlow = z
  .object({
    /** Omtrent så lenge er hendene opptatt, for en som ikke har det travelt. */
    activeMinutes: MinuteRange,
    /** Maten passer seg selv etterpå, så man kan gjøre noe annet på kjøkkenet. */
    unattended: z.boolean(),
    /** Kan gjøres tidligere enn der det står, uten at maten blir dårligere. Aldri koking eller steking. */
    flexible: z.boolean(),
  })
  .strict();
export type StepFlow = z.infer<typeof StepFlow>;

/**
 * Ett strukturert steg. `order` gir sekvensen; `dependsOn` lar oss modellere at noe kan gjøres mens
 * en timer går (en liten avhengighetsgraf), uten å bryte med en enkel lineær visning.
 */
export const RecipeStep = z.object({
  id: Id,
  /** Sekvensnummer i oppskriften (0-basert). Unikhet/rekkefølge håndheves på oppskriftsnivå senere. */
  order: z.number().int().nonnegative(),
  kind: StepKind,
  /** Brukerrettet instruksjon på norsk bokmål. ALLTID påkrevd – fallback for visning. */
  text: z.string().min(1),
  /** Ingredienslinjene (posisjoner) steget gjelder, for skalering og naturlig enhetsvisning. */
  ingredientRefs: z.array(StepIngredientRef).default([]),
  /** Utstyr steget krever (utledet), f.eks. «stekepanne», «målebeger», «liten skål». */
  equipment: z.array(z.string().min(1)).default([]),
  timer: StepTimer.optional(),
  /**
   * Mellomlagringsbeholdere dette steget FYLLER (mise en place). Etiketten defineres her; senere
   * tilberedingssteg refererer beholderen via `id` i `usesContainerIds`. Additivt/valgfritt –
   * eldre steg uten beholder-modellering er fortsatt gyldige.
   */
  introducesContainers: z.array(RecipeStepContainer).default([]),
  /**
   * Beholder-id-er dette steget HENTER FRA. Hver må være innført (`introducesContainers`) i et
   * TIDLIGERE steg (lavere `order`); konsistensen sjekkes deterministisk (`checkStepContainerConsistency`).
   */
  usesContainerIds: z.array(Id).default([]),
  /**
   * Stegene som må være helt ferdige, også ventetiden, før dette kan begynne. En tom liste betyr bare «ingen» når
   * stegene har `flow`; ellers er det ukjent (`stepFlowProblems`).
   */
  dependsOn: z.array(Id).default([]),
  /** Ugyldig `flow` regnes som om den mangler, så den aldri stopper en oppskrift. */
  flow: StepFlow.optional().catch(undefined),
  /** Sensorisk signal i stedet for/i tillegg til tid, f.eks. «til løken er blank». */
  sensoryCue: z.string().min(1).optional(),
});
export type RecipeStep = z.infer<typeof RecipeStep>;
