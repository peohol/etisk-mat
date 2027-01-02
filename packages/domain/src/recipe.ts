import { z } from "zod";
import { Id, IsoDateTime, LifecycleStatus, Slug } from "./common";
import {
  CanonicalUnit,
  DisplayUnit,
  displayToCanonical,
  hasDeterministicConversion,
} from "./units";
import { SourceMetadata } from "./source";
import { Score } from "./score";
import { LineCoating } from "./coating";
import { LineCookingWater } from "./cookingWater";
import { MeasuredAs } from "./cookedForm";
import { LineEdibleWeight } from "./edibleWeight";
import { AppliedAdaptation } from "./recipeAdaptation";
import { RecipeCategories, withoutCategoryTags } from "./recipeCategory";
import { RecipeStep } from "./recipeStep";
import { RecipePortions } from "./recipePortions";
import { ServingsRange } from "./servingsRange";
import { gramsForServings } from "./standardPortion";

/**
 * En ingrediens slik den brukes i en oppskrift.
 * Visningsmengden holdes i tillatt visningsenhet (g/ml/ts/ss/stk), mens kanonisk
 * mengde (g/ml) brukes til all intern beregning.
 *
 * Konsistens (ADR 0006 + ADR 0029): når visningsenheten har en deterministisk omregning
 * (g/ml/ts/ss), er `canonicalQuantity`/`canonicalUnit` PÅKREVD og må stemme med omregningen.
 * For `stk` finnes ikke omregningsgrunnlaget i RecipeIngredient alene (det krever standardvekt
 * per ingrediens), så kanonisk masse er VALGFRI – telte råvarer uten kjent/meningsfull standardvekt
 * (f.eks. «frø fra 3 kardemommekapsler») kan oppgis uten masse. Oppgis den, må mengde og enhet
 * oppgis sammen. Skåringslaget degraderer grasiøst når massen mangler (`missing_canonical_mass`).
 *
 * Uspesifisert mengde (ADR 0054): mengder som styres av individuelle forhold (formstørrelse,
 * antall lag, smak – f.eks. lasagneplater, «masse basilikum», «salt etter behov») markeres
 * eksplisitt med `unspecifiedQuantity: true`. Da utelates ALLE mengdefeltene, doseringshintet
 * legges i `note`, og linjen porsjonsskaleres ikke. Markøren er bevisst `literal(true)`:
 * fravær betyr at mengde+enhet er påkrevd, slik at en agent ikke kan «glemme» mengden og få
 * linjen godkjent som uspesifisert.
 */
/**
 * De faste formuleringene en linje som er godtatt uten mengde kan vises med (ADR 0184). Fast liste, så
 * notatet aldri blir fritekst fra en agent.
 */
export const UnspecifiedQuantityNote = z.enum([
  "etter smak",
  "til dryssing",
  "til servering",
  "til pynt",
]);
export type UnspecifiedQuantityNote = z.infer<typeof UnspecifiedQuantityNote>;

/** Notater som sier at en linje uten mengde er pynt, stekefett eller smakssetting. */
const MINOR_USE_NOTE =
  /(^|[\s,;(])(en klype|til (pynt|garnering|garnityr|servering|steking|brødskive|smøring|pensling|dryss|ringl|strø|å (steke|smøre|pensle|dryss|strø|pynt))|etter (smak|behov))/iu;

/**
 * Er en linje uten mengde bare pynt, stekefett eller smakssetting, og dermed ubetydelig for retten? En
 * hovedingrediens kilden ikke oppga mengden av (egg i stekt ris), er det ikke: der mangler mengden (#714).
 */
export function isMinorUseLine(
  line: Pick<RecipeIngredient, "note" | "isGarnish" | "unspecifiedAccepted">,
): boolean {
  return (
    line.isGarnish === true ||
    line.unspecifiedAccepted === true ||
    (line.note !== undefined && MINOR_USE_NOTE.test(line.note))
  );
}

export const RecipeIngredient = z
  .object({
    ingredientId: Id,
    /** Visningsmengde. Utelates KUN sammen med `unspecifiedQuantity: true` (ADR 0054). */
    displayQuantity: z.number().positive().optional(),
    /**
     * Nedre verdi når kilden oppgir et intervall («2–3 skiver»), i samme enhet som `displayQuantity`.
     * `displayQuantity` er alltid HØYESTE verdi, og alt regnes med den (ADR 0101 pkt. 5, #616). Nedre
     * verdi er bare visning. Settes av koden (`withSourceRange`), aldri av en modell.
     */
    displayQuantityMin: z.number().positive().optional(),
    /** Visningsenhet. Oppgis sammen med `displayQuantity`. */
    displayUnit: DisplayUnit.optional(),
    /** Eksplisitt markør for uspesifisert mengde (ADR 0054). Se skjemakommentaren. */
    unspecifiedQuantity: z.literal(true).optional(),
    /**
     * Uspesifisert mengde er GODTATT av redaksjonen (ADR 0184): linjen publiseres uten mengde, vises
     * med notatet («etter smak»), porsjonsskaleres ikke og teller ikke i skårene. Bare gyldig sammen med
     * `unspecifiedQuantity`. Uten denne markøren er en uspesifisert mengde en blokkerende mangel.
     */
    unspecifiedAccepted: z.literal(true).optional(),
    /** Kanonisk mengde (g/ml). Påkrevd for g/ml/ts/ss; valgfri for `stk` (ADR 0029). */
    canonicalQuantity: z.number().positive().optional(),
    /** Kanonisk enhet (g/ml). Oppgis sammen med `canonicalQuantity`. */
    canonicalUnit: CanonicalUnit.optional(),
    /**
     * Telt delenhet for en `stk`-linje: settes når antallet teller navngitte DELER av den hele
     * varen (f.eks. «fedd» av en hvitløk, «skive» av et brød, «båt» av en løk) i stedet for hele
     * stykker. Da er ingrediensens `gramPerPiece` (den HELE varen) feil omregningsgrunnlag, og
     * masselaget bruker den ikke: linjen må i stedet bære en eksplisitt `canonicalQuantity` i gram,
     * ellers gir den ikke massebidrag (`missing_canonical_mass`). Skiller seg fra `form` (hvordan en
     * hel vare er DELT OPP, f.eks. «i båter»), som ikke endrer antallssemantikken. Kun gyldig for
     * `stk`. Norsk bokmål. Se ADR 0099.
     */
    countedUnit: z.string().min(1).optional(),
    /** Tilberedningsnotat eller doseringshint, f.eks. "finhakket", "etter behov". Norsk bokmål. */
    note: z.string().min(1).optional(),
    /**
     * Seksjon i ingredienslisten når retten har komponenter som tilberedes hver for seg,
     * f.eks. "Tomatsaus" / "Hvit saus" (ADR 0054). Norsk bokmål. Linjer uten seksjon vises samlet.
     */
    section: z.string().min(1).optional(),
    optional: z.boolean().default(false),
    // Strukturerte parser-felter (ADR 0052, ingrediensparsing-steget). Valgfrie og UTEN defaults
    // så de er rent additive; persistens-kolonner kommer med pipeline-migrasjonene (TODO.md).
    /** Bearbeidingsform, f.eks. "finhakket", "i terninger", "revet". Norsk bokmål. */
    form: z.string().min(1).optional(),
    /** Tilstand, f.eks. "rå", "kokt", "hermetisert", "tørket". Norsk bokmål. */
    condition: z.string().min(1).optional(),
    /** Garnityrstatus: ingrediensen er pynt/tilbehør, ikke del av selve retten. */
    isGarnish: z.boolean().optional(),
    /**
     * Referanse til en UNDEROPPSKRIFT (en annen `Recipe`) når denne linjen egentlig er en sammensatt
     * rett brukt som «ingrediens» (f.eks. pico de gallo i guacamole). Valgfri og additiv (ADR 0120):
     *  - `ingredientId` forblir PÅKREVD og er linjens visnings-/plassholderidentitet, så all eksisterende
     *    visning/deteksjon/review virker uendret når feltet ikke er satt.
     *  - Mengden (`displayQuantity`/`canonicalQuantity`) er mengden av underoppskriften foreldreretten
     *    bruker, og resolves til masse som enhver annen linje.
     *  - Skåringslaget flater ut underoppskriftens egne ingredienser inn i foreldreretten (massevektet,
     *    prinsipp 8) via `buildEffectiveRecipe`; selve lenkingen settes i apply-/pipeline-laget.
     * En linje kan ikke referere seg selv som underoppskrift (sjekkes på oppskriftsnivå/utflatingen, ikke
     * her, siden linjen ikke kjenner foreldrerettens id).
     */
    subRecipeId: Id.optional(),
    /**
     * Kildelinjene denne linjen bygger på, ordrett fra uthentingen (`sourceIngredientLines`). Brukes til
     * å oppdage at en mengde kilden oppgir, er falt bort (`lostSourceQuantities`). Utelates for en linje
     * som ikke står i kildens ingrediensliste. Er mengden rettet etter andre ord i kilden, står de også her
     * (`withSourceText`, #881). Vises ikke, men lagres, for ordlyden kan avgjøre vekten (#918, #924).
     */
    sourceLines: z.array(z.string().min(1)).min(1).optional(),
    /**
     * Mengden er én kildebelagt standardporsjon per person (ADR 0184 pkt. 8): så mange gram per porsjon.
     * Endres et anslått antall porsjoner, regner koden mengden om (#674). Settes av beslutningen
     * `set_quantity`, aldri av en modell. Intern sporbarhet: vises ikke og lagres ikke i databasen.
     */
    gramPerServing: z.number().positive().optional(),
    /**
     * Ingrediensen en uavhengig kontroll har bekreftet at linjen skal ha (`choose_match`, #713). Gjelder
     * bare så lenge den er lik `ingredientId`: byttes ingrediensen, må koblingen vurderes på nytt. Settes
     * aldri av en modell. Intern sporbarhet: vises ikke og lagres ikke i databasen.
     */
    confirmedIngredientId: Id.optional(),
    /**
     * Fremgangsmåten viser at vekten på boksen er med væsken, selv om kildelinjen ikke sier det (#1078). Settes av
     * koden (`withLiquidFromSteps`), aldri av en modell. Gir spørsmålet om `edibleWeight`, og vekten er ukjent til
     * det er besvart.
     */
    weightWithLiquid: z.literal(true).optional(),
    /**
     * Om vannet på linjen er kokevann som helles av, og derfor ikke regnes med (#1121). Settes av koden
     * (`withCookingWaterFromSteps`) eller av beslutningen `set_edible_weight`, aldri av en modell. Utelatt: vannet blir
     * igjen i retten.
     */
    cookingWater: LineCookingWater.optional(),
    /**
     * Hvor mye av den oppgitte vekten som spises, når vekten kan være med bein, skall (#868) eller væske (#910). Uten
     * feltet gjelder regelen i `lineEdibleWeight`. Settes av beslutningen `set_edible_weight`, aldri av
     * en modell.
     */
    edibleWeight: LineEdibleWeight.optional(),
    /**
     * Linjens rolle i en panering (#869): bare det som fester seg, regnes som spist. Settes av beslutningen
     * `set_coating`, aldri av en modell.
     */
    coating: LineCoating.optional(),
    /**
     * Om mengden er målt før eller etter koking (#932), når kildens ordlyd ikke avgjør det eller mengden er
     * redigert. Settes av beslutningen `set_quantity` eller av redigeringen, aldri av en modell. Uten feltet
     * gjelder regelen i `measuredFormOf`.
     */
    measuredAs: MeasuredAs.optional(),
  })
  .superRefine((ingredient, ctx) => {
    // `countedUnit` (telt delenhet som «fedd»/«skive»/«båt») gir bare mening for `stk` – det teller
    // deler av den hele varen. På andre visningsenheter, eller uten enhet, er det en feil (ADR 0099).
    if (ingredient.countedUnit !== undefined && ingredient.displayUnit !== "stk") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["countedUnit"],
        message: 'countedUnit kan bare brukes når visningsenheten er "stk".',
      });
    }

    if (ingredient.edibleWeight !== undefined && ingredient.canonicalUnit !== "g") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["edibleWeight"],
        message: "edibleWeight gjelder bare en linje med vekt i gram.",
      });
    }

    if (ingredient.unspecifiedAccepted && !ingredient.unspecifiedQuantity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["unspecifiedAccepted"],
        message: "unspecifiedAccepted kan bare settes sammen med unspecifiedQuantity (ADR 0184).",
      });
    }

    if (ingredient.unspecifiedQuantity) {
      // Uspesifisert mengde: ingen mengdefelter tillatt (ADR 0054).
      const quantityFields = [
        "displayQuantity",
        "displayQuantityMin",
        "displayUnit",
        "canonicalQuantity",
        "canonicalUnit",
      ] as const;
      for (const field of quantityFields) {
        if (ingredient[field] !== undefined) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [field],
            message: `"${field}" kan ikke oppgis når unspecifiedQuantity er satt (ADR 0054).`,
          });
        }
      }
      return;
    }

    if (ingredient.displayQuantity === undefined || ingredient.displayUnit === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [ingredient.displayQuantity === undefined ? "displayQuantity" : "displayUnit"],
        message:
          "displayQuantity og displayUnit er påkrevd når unspecifiedQuantity ikke er satt (ADR 0054).",
      });
      return;
    }

    if (
      ingredient.displayQuantityMin !== undefined &&
      ingredient.displayQuantityMin >= ingredient.displayQuantity
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["displayQuantityMin"],
        message: "displayQuantityMin må være lavere enn displayQuantity (høyeste verdi, ADR 0101).",
      });
    }

    if (hasDeterministicConversion(ingredient.displayUnit)) {
      // Deterministisk visningsenhet: kanonisk mengde er påkrevd og må stemme med omregningen.
      if (ingredient.canonicalQuantity === undefined || ingredient.canonicalUnit === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["canonicalQuantity"],
          message: `Visningsenhet "${ingredient.displayUnit}" har deterministisk omregning; kanonisk mengde og enhet er påkrevd.`,
        });
        return;
      }
      const expected = displayToCanonical(ingredient.displayQuantity, ingredient.displayUnit);
      if (ingredient.canonicalUnit !== expected.unit) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["canonicalUnit"],
          message: `Forventet kanonisk enhet "${expected.unit}" for visningsenhet "${ingredient.displayUnit}".`,
        });
      }
      if (Math.abs(ingredient.canonicalQuantity - expected.quantity) > 1e-6) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["canonicalQuantity"],
          message: `Kanonisk mengde ${ingredient.canonicalQuantity} stemmer ikke med forventet ${expected.quantity} (${ingredient.displayQuantity} ${ingredient.displayUnit}).`,
        });
      }
      return;
    }

    // `stk`: kanonisk masse er valgfri, men mengde og enhet må oppgis samlet (begge eller ingen).
    const hasQuantity = ingredient.canonicalQuantity !== undefined;
    const hasUnit = ingredient.canonicalUnit !== undefined;
    if (hasQuantity !== hasUnit) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasQuantity ? "canonicalUnit" : "canonicalQuantity"],
        message: "Kanonisk mengde og enhet må oppgis sammen (eller utelates begge) for stk.",
      });
    }
  });
export type RecipeIngredient = z.infer<typeof RecipeIngredient>;

export const Recipe = z
  .object({
    id: Id,
    /**
     * Stabil EKSTERN identitet (fixture-id, f.eks. «recipe-eggerore») bevart gjennom persisteringen
     * (ADR 0144). Domenets `id` er UUIDv5 ved lagring (ADR 0025/0049), mens web nøkler overlegg/
     * substitusjoner/vurderinger på fixture-id-en. Live-lese-broen (`recipe-id-bridge.ts`) leser
     * dette feltet for å gjenopprette fixture-id-en i stedet for å gjette `recipe-${slug}`. Valgfri/
     * additiv: rader uten en kjent fixture-id (f.eks. needs_review uten seeding) har den ikke.
     */
    externalId: Id.optional(),
    /** Tittel på norsk bokmål. */
    title: z.string().min(1),
    slug: Slug,
    description: z.string().optional(),
    servings: z.number().int().positive(),
    /**
     * Kilden oppgir ikke ett bestemt antall porsjoner, så `servings` er et anslag uten kilde (#674).
     * Settes av koden etter standardiseringen, aldri av en modell. Alle tall per porsjon bygger på
     * antallet, så leseren ser alltid at det er et anslag.
     */
    servingsNotInSource: z.literal(true).optional(),
    /**
     * Anslaget er foreslått av én agent og godkjent av en annen, og kan vises merket på nettstedet. Uten
     * denne holdes en oppskrift med anslag tilbake fra publisering (`missing_servings`). Settes bare av
     * beslutningen `set_servings`, aldri av en modell.
     */
    servingsEstimateApproved: z.literal(true).optional(),
    /**
     * Intervallet når kilden oppgir porsjonene slik («6–8 porsjoner»). `servings` er da tallet koden regner
     * med (`servingsForRange`), og leseren ser hele intervallet. Settes av koden, aldri av en modell.
     */
    servingsRange: ServingsRange.optional(),
    /**
     * Kildens ord om porsjonene, vurderingen bak `servings`, og hva retten spises med (ADR 20270101-h4x4). Kilden settes av
     * koden, resten av en agent. Lagres i oppskriftsfila, som `categories`.
     */
    portions: RecipePortions.optional(),
    /**
     * Samlet tid i minutter, slik kilden oppgir den. Settes av koden (`withSourceTotalTime`) og står tom
     * når kilden ikke oppgir noen (#689).
     */
    totalTimeMinutes: z.number().int().positive().optional(),
    /**
     * Anslått pris per porsjon i norske kroner. Faktatall (grovt anslag) – bør på sikt
     * knyttes til en priskilde. Valgfritt i v1; vises tydelig som anslag.
     */
    pricePerServingNok: z.number().nonnegative().optional(),
    ingredients: z.array(RecipeIngredient).min(1),
    /**
     * Ingredienser en vurdering har tatt ut av oppskriften. Kilden og stegene kan fortsatt nevne dem, så
     * steg-genereringen får beskjed om å utelate dem, og kontrollen melder fra hvis de står der likevel.
     * Settes bare av `planReviewResolutions`.
     */
    removedIngredientIds: z.array(Id).min(1).optional(),
    /**
     * Det som er endret fra kilden med vilje, med grunn (ADR 20270102-vftf). Linjene det gjelder, har den nye teksten i
     * `sourceLines`. Settes av koden fra en gjennomgått fil, aldri av en modell.
     */
    adaptation: AppliedAdaptation.optional(),
    /** Utstyr som trengs (valgfritt). Norsk bokmål. */
    equipment: z.array(z.string().min(1)).default([]),
    /** Forberedelser (mise en place), ett steg per element. Norsk bokmål. */
    preparationSteps: z.array(z.string().min(1)).default([]),
    /** Tilbereding (selve kokingen/stekingen), ett steg per element. Norsk bokmål. */
    cookingSteps: z.array(z.string().min(1)).default([]),
    /** Flat fremgangsmåte (kanonisk for matlagingsmodus), ett steg per element. Norsk bokmål. */
    steps: z.array(z.string().min(1)).min(1),
    /**
     * Strukturerte, maskinlesbare steg (ADR 0026/0104): den AUTORITATIVE steg-representasjonen når den
     * finnes. Visning + matlagingsmodus foretrekker disse (gruppering på `kind` → Forberedelser/
     * Tilbereding, utstyr per steg) og faller tilbake til deterministisk utledede steg
     * (`buildGuidedSteps`) for eldre oppskrifter. Valgfri – oppskrifter med kun string[]-steg er
     * fortsatt gyldige (bakoverkompatibelt).
     */
    structuredSteps: z.array(RecipeStep).min(1).optional(),
    /** Ikke-forhandlelig: provenance er PÅKREVD. Ingen oppskrift uten kilde. */
    source: SourceMetadata,
    /**
     * Oppskriftsnivåskårer. Skal beregnes fra underliggende data,
     * ikke som naivt gjennomsnitt av ferdige ingrediensskårer.
     */
    scores: z.array(Score).default([]),
    /** Hvilken pipeline-kjøring som produserte/oppdaterte oppskriften (valgfri kobling). */
    provenanceRunId: Id.optional(),
    /** Frie emneknagger («gresk», «kald»). De som sier det samme som en kategori, lukes ut (#825). */
    tags: z.array(z.string().min(1)).default([]).transform(withoutCategoryTags),
    /** Måltid, serveringsrolle og rettstype (#825). Utelatt = ikke kategorisert ennå. */
    categories: RecipeCategories.optional(),
    /** Livssyklus. Oppskrift har alltid påkrevd `source`, så publisering har alltid kilde. */
    status: LifecycleStatus.default("draft"),
    /** Markerer eksempel-/placeholderdata på entitetsnivå. */
    isExampleData: z.boolean().default(false),
    createdAt: IsoDateTime,
    updatedAt: IsoDateTime,
  })
  .refine((recipe) => recipe.status !== "published" || !recipe.isExampleData, {
    message: "Eksempeldata kan ikke ha status 'published'.",
    path: ["status"],
  })
  .refine((recipe) => !recipe.servingsEstimateApproved || recipe.servingsNotInSource, {
    message: "Et godkjent anslag på porsjoner gjelder bare når kilden ikke oppgir antallet.",
    path: ["servingsEstimateApproved"],
  })
  .refine(
    ({ servings, servingsRange: range, servingsNotInSource }) =>
      range === undefined ||
      (servings >= range.min && servings <= range.max && !servingsNotInSource),
    {
      message: "Antallet må ligge i kildens intervall, og er da ikke et anslag uten kilde.",
      path: ["servingsRange"],
    },
  )
  .superRefine((recipe, ctx) => {
    recipe.ingredients.forEach((line, position) => {
      if (line.gramPerServing === undefined) return;
      const grams = gramsForServings(line.gramPerServing, recipe.servings);
      if (line.displayUnit === "g" && line.displayQuantity === grams) return;
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ingredients", position, "gramPerServing"],
        message: `Mengden skal være ${grams} g: ${line.gramPerServing} g per porsjon × ${recipe.servings} porsjoner.`,
      });
    });
  });
export type Recipe = z.infer<typeof Recipe>;

/**
 * Fjerner det modellen ikke har lov til å bestemme når den standardiserer en oppskrift:
 *  - `unspecifiedAccepted` settes bare av `planReviewResolutions` etter en regel og uavhengig kontroll
 *    (ADR 0184), så en modell kan ikke godta sin egen mengdeløse linje;
 *  - `gramPerServing` settes bare av `planReviewResolutions` når koden har regnet ut en standardporsjon;
 *  - `confirmedIngredientId` settes bare av `planReviewResolutions` etter uavhengig kontroll (#713);
 *  - `weightWithLiquid` settes bare av `withLiquidFromSteps` (#1078), og `cookingWater` av
 *    `withCookingWaterFromSteps` og `planReviewResolutions` (#1121);
 *  - `edibleWeight`, `coating` og `measuredAs` settes av `planReviewResolutions` etter uavhengig kontroll
 *    (#868, #869, #932);
 *  - om antallet porsjoner er et anslag, settes av `withServingsOrigin`, og et anslag godkjennes bare av
 *    `planReviewResolutions` etter uavhengig kontroll (#674);
 *  - vurderingen av porsjonene gjøres for seg (ADR 20270101-h4x4);
 *  - hva som er tatt ut av oppskriften, settes av `planReviewResolutions`, og tilpasninger av `adaptRecipe`;
 *  - skår og pris regnes ut av koden fra kildebelagte data (prinsipp 9, #689);
 *  - de strukturerte stegene lages og kontrolleres i et eget steg, og publisering skjer gjennom porten.
 * Ren funksjon.
 */
export function withoutModelDecisions(recipe: Recipe): Recipe {
  const {
    pricePerServingNok: _price,
    structuredSteps: _steps,
    servingsNotInSource: _servingsOrigin,
    servingsEstimateApproved: _servingsApproval,
    servingsRange: _servingsRange,
    portions: _portions,
    removedIngredientIds: _removed,
    adaptation: _adaptation,
    ...rest
  } = recipe;
  return {
    ...rest,
    scores: [],
    status: "draft",
    ingredients: recipe.ingredients.map((line) => {
      const {
        unspecifiedAccepted: _accepted,
        gramPerServing: _portion,
        confirmedIngredientId: _confirmed,
        weightWithLiquid: _withLiquid,
        cookingWater: _cookingWater,
        edibleWeight: _edibleWeight,
        coating: _coating,
        measuredAs: _measuredAs,
        ...kept
      } = line;
      return kept;
    }),
  };
}
