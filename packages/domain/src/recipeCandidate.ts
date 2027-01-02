import { z } from "zod";
import { haveSameIngredientLines } from "./candidateFingerprint";
import { Id, IsoDateTime, isHttpUrl } from "./common";

/**
 * Kandidat-statusmaskinen for oppskriftspipelinen (ADR 0052).
 *
 * En oppskriftskandidat beveger seg sekvensielt gjennom pipelinen; statusen er navnet på det
 * SIST FULLFØRTE steget, og hvert pipelinesteg er den eneste komponenten som kan flytte
 * kandidaten videre. Dette er rene datakontrakter – orkestratoren (apps/worker) håndhever
 * overgangene via `canTransitionCandidate`.
 */

/** Status = sist fullførte pipelinesteg (pluss utfallene rejected/needs_review/published). */
export const RecipeCandidateStatus = z.enum([
  "discovered", // funnet av crawler/kilde-oppdagelse, ikke hentet ennå
  "fetched", // råinnhold hentet med snapshot
  "prefiltered", // passert deterministisk dedup-forfilter (URL/tittel-fingeravtrykk)
  "extracted", // strukturert JSON trukket ut av råkilden (kildespråk)
  "standardized", // oversatt til bokmål, enheter og stilguide
  "parsed", // ingredienslinjer parset til strukturerte komponenter
  "deduped", // passert semantisk dedup («samme rett?»)
  "canonicalized", // ingredienser kanonisert (aliaser/kategorier)
  "blocked_on_ingredients", // holdt tilbake – for tynn til noen skår; admin-kø for datautfylling (ADR 0093)
  "evidence_gathered", // fagagentene har levert bevis for sine dimensjoner
  "scored", // versjonerte skåringsformler kjørt
  "explained", // forklaringer (kort + teknisk) generert
  "equipped", // utstyrsliste + omskrevne trinn (beholder-reglene R1–R11)
  "reviewed", // skeptiker + deterministisk publiserings-gate har vurdert
  "published", // publisert (livssyklus-gaten i Recipe styrer selve synligheten)
  "needs_review", // stoppet for manuell vurdering
  "rejected", // forkastet (se RejectedCandidate-arkivet)
]);
export type RecipeCandidateStatus = z.infer<typeof RecipeCandidateStatus>;

/**
 * Tillatte statusoverganger (ADR 0052):
 * den lineære løypa + forkastningsgrenene (forfilter, ekstraksjon «ikke en oppskrift» (ADR 0134),
 * semantisk dedup, etikk-gate, review),
 * needs_review-utfallet fra review, manuell retur needs_review → reviewed, requeue-re-inntak
 * needs_review → evidence_gathered (admin korrigerte issuene og ba om ny kjøring, ADR 0102/0103 –
 * speiler oppdateringsagenten), og oppdateringsagentens re-inntak published → evidence_gathered
 * (nye kilder/formelversjoner).
 *
 * Levedyktighets-gaten (ADR 0093, reviderer ADR 0089): canonicalized kan også gå til
 * blocked_on_ingredients (holdt tilbake – retten er for tynn til å gi noen skår). En tilbakeholdt
 * kandidat kan re-inntas til canonicalized (ny sjekk etter at data er fylt) eller forkastes – den er
 * IKKE terminal og går ALDRI til admin-review.
 *
 * Mal-uten-mengder-ruten (ADR 0163/0164): canonicalized kan også gå DIREKTE til needs_review når
 * retten er en rendyrket «komponer selv»-/teknikk-mal – ALLE ingredienslinjer er uspesifiserte
 * («etter smak») eller garnityr, så ingen skår kan beregnes OG datautfylling har ingenting å fylle.
 * Da er problemet INNHOLD (mengdene finnes ikke i kilden), ikke manglende data, og hører hjemme i
 * innholds-review med de deterministiske ill_defined_quantity-blockerne (som admin løser med
 * set_quantity eller forkaster). Dette er den ENESTE veien inn i needs_review uten skårer; alle andre
 * needs_review-kandidater er skåret først (via reviewed). Overgangen er eksplisitt og ærlig – vi
 * hopper IKKE gjennom mellomstatuser (evidence_gathered/scored/…) retten aldri faktisk passerte.
 *
 * Ny henting (ADR 20261226-n31x): er kildesiden endret, går kandidaten tilbake til `prefiltered` med den nye
 * kildeteksten og leses på nytt. Det gjelder oppskrifter som er ferdige eller venter (published,
 * needs_review, blocked_on_ingredients), og stegene der en dårlig kildeside kan stanse lesingen
 * (prefiltered, extracted, parsed), så siden kan hentes igjen når den er rettet.
 */
export const RECIPE_CANDIDATE_TRANSITIONS: Readonly<
  Record<RecipeCandidateStatus, readonly RecipeCandidateStatus[]>
> = {
  discovered: ["fetched"],
  fetched: ["prefiltered", "rejected"],
  // Ekstraksjonssteget kan forkaste når råkilden ikke er en oppskrift (ADR 0134): da svarer agenten
  // med nødutgangen «ingen komplett oppskrift funnet», og kandidaten arkiveres rent (reason
  // `not_a_recipe`) i stedet for å stå fast på en valideringsfeil.
  prefiltered: ["extracted", "rejected", "prefiltered"],
  extracted: ["standardized", "prefiltered"],
  standardized: ["parsed"],
  parsed: ["deduped", "rejected", "prefiltered"],
  deduped: ["canonicalized"],
  canonicalized: ["evidence_gathered", "blocked_on_ingredients", "needs_review"],
  blocked_on_ingredients: ["canonicalized", "rejected", "prefiltered"],
  evidence_gathered: ["scored"],
  scored: ["explained", "rejected"],
  explained: ["equipped"],
  // `explained`: kontrollen fant en tungvint arbeidsflyt, så stegene skrives på nytt én gang.
  equipped: ["reviewed", "explained"],
  reviewed: ["published", "needs_review", "rejected"],
  // `explained`: bare stegene skrives på nytt, med skårene og forklaringen fra før (ADR 20261229-st09).
  // `rejected`: oppskriften er tatt ut av bruk (ADR 20270102-vftf).
  published: ["evidence_gathered", "explained", "prefiltered", "rejected"],
  needs_review: ["reviewed", "rejected", "evidence_gathered", "explained", "prefiltered"],
  rejected: [],
};

/** Avgjør om en statusovergang er tillatt i statusmaskinen. */
export function canTransitionCandidate(
  from: RecipeCandidateStatus,
  to: RecipeCandidateStatus,
): boolean {
  return RECIPE_CANDIDATE_TRANSITIONS[from].includes(to);
}

/** `rejected` er terminal; `published` kan re-inntas av oppdateringsagenten. */
export function isTerminalCandidateStatus(status: RecipeCandidateStatus): boolean {
  return RECIPE_CANDIDATE_TRANSITIONS[status].length === 0;
}

/** Statusene som kan gå tilbake til `prefiltered`. `fetched` går dit i den vanlige løypa. */
const REFETCHABLE: ReadonlySet<string> = new Set(
  RecipeCandidateStatus.options.filter(
    (status) => status !== "fetched" && canTransitionCandidate(status, "prefiltered"),
  ),
);

/** Kan kilden hentes på nytt for en kandidat med denne statusen? */
export function canRefetchCandidate(status: string): boolean {
  return REFETCHABLE.has(status);
}

/**
 * Kan kandidaten settes tilbake til skåring og gå gjennom publiseringsgaten på nytt, fordi en feil i koden er
 * rettet? Det gjelder oppskrifter som er ferdige eller står til vurdering (ADR 20261226-d56f pkt. 8).
 */
export function canRescoreCandidate(status: string): boolean {
  return status === "needs_review" || status === "published";
}

const BEFORE_IMPORT: ReadonlySet<RecipeCandidateStatus> = new Set<RecipeCandidateStatus>([
  "discovered",
  "fetched",
  "prefiltered",
  "extracted",
  "standardized",
  "parsed",
]);

/**
 * Er oppskriften fortsatt ikke lest ferdig fra kilden? Oppskriftsfila skrives når den er godkjent som egen
 * rett (`deduped`). Finnes det en fil før det, er den versjonen fra før kilden ble hentet på nytt.
 */
export function isBeforeRecipeImport(status: RecipeCandidateStatus): boolean {
  return BEFORE_IMPORT.has(status);
}

/**
 * Prefiksene i `recipe_rerun_requests.candidate_id` sier hva som er bestilt. Nettstedet skriver dem, og pipelinen
 * leser dem.
 */
const REFETCH_ORDER_PREFIX = "refetch:";
const REREAD_ORDER_PREFIX = `${REFETCH_ORDER_PREFIX}reread:`;

/**
 * Id-en en bestilling av ny henting lagres med. `rereadUnchanged`: oppskriften skal leses på nytt også når siden
 * er uendret, fordi koden som leser den, er rettet (#862).
 */
export const refetchOrderId = (candidateId: string, rereadUnchanged = false): string =>
  `${rereadUnchanged ? REREAD_ORDER_PREFIX : REFETCH_ORDER_PREFIX}${candidateId}`;

const STEPS_ORDER_PREFIX = "steps:";

/** Id-en en bestilling av nye steg uten ny skåring lagres med (ADR 20261229-st09). */
export const stepsOrderId = (candidateId: string): string => `${STEPS_ORDER_PREFIX}${candidateId}`;

/** Sier raden bare hva som er bestilt for en oppskrift, ved siden av oppskriftens egen rad? */
export const isOrderDetail = (id: string): boolean =>
  id.startsWith(REFETCH_ORDER_PREFIX) || id.startsWith(STEPS_ORDER_PREFIX);

/**
 * En oppskriftskandidat i pipelinen. Bevisst slank: artefaktene (snapshot, utkast-Recipe,
 * bevis, skårer) bor i sine egne modeller og refereres med id-er; kandidaten bærer status
 * og sporbarheten mellom stegene.
 */
export const RecipeCandidate = z.object({
  id: Id,
  status: RecipeCandidateStatus,
  /** Godkjent kilde (SourceRecord) kandidaten kommer fra. Krav: approved + full + recipe (ADR 0051). */
  sourceRecordId: Id,
  /** Kandidatens kilde-URL. */
  sourceUrl: z.string().url().refine(isHttpUrl, "sourceUrl må være en http(s)-adresse."),
  /** Deterministisk fingeravtrykk (URL-/tittel-hash) for dedup-forfilteret og arkivoppslag. */
  fingerprint: z.string().min(1),
  /** Snapshot av råinnholdet (settes ved `fetched`). */
  sourceSnapshotId: Id.optional(),
  /** Utkast-oppskriften kandidaten bygger (settes ved `extracted`/`standardized`). */
  recipeId: Id.optional(),
  /** Innsendingen fra admin kandidaten kom fra (`RecipeSubmission.id`), når den ble sendt inn der. */
  submissionId: Id.optional(),
  /** Tittel slik den fremstår i kilden (kan avvike fra standardisert tittel). */
  sourceTitle: z.string().min(1).optional(),
  /** Kildespråk (BCP 47, f.eks. "en", "nb"). */
  sourceLanguage: z.string().min(2).optional(),
  /** ProvenanceRun-id-er for stegene som er kjørt, i rekkefølge. */
  provenanceRunIds: z.array(Id).default([]),
  /** Siste feilmelding når et steg feilet (kandidaten blir stående i forrige status). */
  lastError: z.string().min(1).optional(),
  discoveredAt: IsoDateTime,
  /**
   * Når kildeteksten sist ble hentet på nytt og tatt i bruk. Løsninger og beslutninger fra før dette gjaldt
   * den forrige teksten. Uten feltet er teksten fra `discoveredAt`.
   */
  sourceRefetchedAt: IsoDateTime.optional(),
  /** Når kilden sist ble sjekket etter en bestilling, også når siden var uendret eller ikke kunne brukes. */
  sourceCheckedAt: IsoDateTime.optional(),
  /**
   * Når en ferdig oppskrift sist ble satt tilbake for å kjøres på nytt (#794). Beslutninger fra før dette gjaldt
   * versjonen som var ferdig da. Settes av `advanceCandidate`.
   */
  reworkStartedAt: IsoDateTime.optional(),
  /**
   * En ferdig oppskrift som bare regnes ut på nytt, fordi koden eller formelen er endret. Da endrer ikke kjøringen
   * om den hører til i den offentlige katalogen (ADR 0157). Fjernes når kandidaten er publisert igjen.
   */
  keepsCatalogPlacement: z.literal(true).optional(),
  /** Når statusen sist endret seg. */
  statusChangedAt: IsoDateTime,
});
export type RecipeCandidate = z.infer<typeof RecipeCandidate>;

/**
 * Forkastningsterskelen for etikk-skåren (0–100): kandidater med skår UNDER terskelen
 * forkastes automatisk av den deterministiske gaten (ADR 0052 steg 11) og arkiveres.
 * Versjonert konstant – endres den, skal det skje bevisst og dokumentert.
 */
export const MIN_ETHICS_SCORE = 10;

/** Avgjør om en etikk-skår (0–100) er under forkastningsterskelen. */
export function shouldRejectForEthics(ethicsScore: number, minScore = MIN_ETHICS_SCORE): boolean {
  return ethicsScore < minScore;
}

/** Hvorfor en kandidat ble forkastet. */
export const RejectedCandidateReason = z.enum([
  "duplicate_prefilter", // deterministisk forfilter: samme URL/tittel-fingeravtrykk
  "duplicate_semantic", // semantisk dedup: samme rett som eksisterende oppskrift
  "not_a_recipe", // ekstraksjon: råkilden er ikke en komplett oppskrift (ADR 0134)
  "ethics_below_threshold", // etikk-skår under MIN_ETHICS_SCORE
  "review_failed", // skeptiker/publiserings-gate avviste
  "manual", // manuell beslutning
  "withdrawn", // tatt ut av bruk etter at den var ferdig (ADR 20270102-vftf)
  "previously_rejected", // samme oppskrift som en vi alt har forkastet, fra en annen side (ADR 20270102-vftf)
]);
export type RejectedCandidateReason = z.infer<typeof RejectedCandidateReason>;

/** Grunnene som gjelder innholdet i oppskriften, og derfor også den samme oppskriften fra en annen side. */
const CONTENT_REASONS: ReadonlySet<RejectedCandidateReason> = new Set(["manual", "withdrawn"]);

/**
 * Arkiv over forkastede kandidater (ADR 0052 steg 11): hindrer at samme kilde vurderes på nytt.
 * `formulaVersion` er PÅKREVD ved etikk-forkastning, slik at oppdateringsagenten kan re-åpne
 * arkiverte forkastninger når skåringsmetodikken endres vesentlig.
 */
export const RejectedCandidate = z
  .object({
    id: Id,
    /** Kandidaten som ble forkastet (kan mangle for forfilter-treff som aldri ble kandidat). */
    candidateId: Id.optional(),
    /** Fingeravtrykk (samme som RecipeCandidate.fingerprint) – oppslagsnøkkelen for crawleren. */
    fingerprint: z.string().min(1),
    sourceUrl: z
      .string()
      .url()
      .refine(isHttpUrl, "sourceUrl må være en http(s)-adresse.")
      .optional(),
    /** Kildens ingredienslinjer. Med dem kjennes oppskriften igjen også fra en annen side. */
    sourceIngredientLines: z.array(z.string().min(1)).optional(),
    reason: RejectedCandidateReason,
    /** Etikk-skåren (0–100) som utløste forkastningen. */
    ethicsScore: z.number().min(0).max(100).optional(),
    /** Skåringsformel-versjonen som ble brukt (f.eks. "ethics-recipe@1.0.0"). */
    formulaVersion: z.string().min(1).optional(),
    /** Eksisterende oppskrift kandidaten var duplikat av (ved dedup-forkastning). */
    duplicateOfRecipeId: Id.optional(),
    notes: z.string().min(1).optional(),
    rejectedAt: IsoDateTime,
  })
  .superRefine((rejected, ctx) => {
    if (rejected.reason === "ethics_below_threshold") {
      if (rejected.formulaVersion === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["formulaVersion"],
          message:
            "formulaVersion er påkrevd ved ethics_below_threshold (oppdateringsagenten trenger den for re-åpning).",
        });
      }
      if (rejected.ethicsScore === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["ethicsScore"],
          message: "ethicsScore er påkrevd ved ethics_below_threshold.",
        });
      }
    }
    if (rejected.reason === "duplicate_semantic" && rejected.duplicateOfRecipeId === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["duplicateOfRecipeId"],
        message:
          "duplicateOfRecipeId er påkrevd ved duplicate_semantic (hvilken rett er den lik?).",
      });
    }
  });
export type RejectedCandidate = z.infer<typeof RejectedCandidate>;

/**
 * Finner en forkastet oppskrift med de samme ingredienslinjene, så den ikke kommer inn igjen under et annet navn eller
 * fra en annen adresse. En annen oppskrift på den samme retten har andre linjer og slipper gjennom.
 */
export function findRejectedWithSameContent(
  ingredientLines: readonly string[],
  rejected: readonly RejectedCandidate[],
): RejectedCandidate | undefined {
  return rejected.find(
    ({ reason, sourceIngredientLines }) =>
      CONTENT_REASONS.has(reason) &&
      sourceIngredientLines !== undefined &&
      haveSameIngredientLines(ingredientLines, sourceIngredientLines),
  );
}
