import { z } from "zod";
import { Id, IsoDateTime, foldDiacritics } from "./common";
import { coatingContextLines, coatingDecisionApplies } from "./coating";
import type { DecidedCookingWater } from "./cookingWater";
import type { LineEdibleWeight } from "./edibleWeight";
import type { SourceCorrection } from "./sourceCorrection";

/**
 * Generalisert review-modell (ADR 0102).
 *
 * De tre eksisterende admin-overlayene (IngredientReviewDecision, RecipeReviewDecision,
 * RecipeAdminState) er «godkjenn/forkast»-aktige. Visjonen krever review som også KORRIGERER data
 * (sett mengde, velg match, legg inn manglende næring/kilde, flett inn underoppskrift). Denne modellen
 * generaliserer dem:
 *
 *   - `ReviewIssue` = et problem pipelinen oppdaget og som krever menneskelig vurdering. Produseres av
 *     pipeline-steg og lever som fil-artefakt under `data/pipeline/` («filer som innboks/arbeidsbenk»).
 *     Tilnærmet uforanderlig; `status` reflekterer livssyklus (open → resolved/dismissed).
 *   - `ReviewResolution` = admins beslutning om ett issue. Lagres i Supabase («Supabase som fasit»),
 *     skrives av admin-server-actions, og effektueres deretter av et idempotent apply-CLI på fil-køen.
 *
 * Issue-id-er er DETERMINISTISKE (se `deriveReviewIssueId`), slik at en resolution forblir koblet til
 * issuet selv om pipelinen kjører på nytt og re-oppdager det samme problemet (samme mønster som
 * deterministiske ingrediens-slugger i apply-reviews).
 */

export const ReviewIssueKind = z.enum([
  "uncertain_ingredient_match", // usikker match mot eksisterende kanonisk ingrediens
  "missing_nutrition", // ingen næringsdekning for ingrediensen
  "manual_nutrition", // næring lagt inn manuelt av admin (fritekst → struktur)
  "missing_micronutrients", // mikronæring mangler (bevisst utelatt, ikke null/gjettet)
  "borrowed_nutrition", // næring lånt fra en lignende ingrediens (analog, lavere confidence)
  "composite_ingredient", // «ingrediensen» er egentlig en sammensatt rett/underoppskrift
  "ill_defined_quantity", // dårlig definert mengde («masse basilikum», «1 klype»)
  "optional_ingredient", // valgfri ingrediens (ikke tillatt i publiserte oppskrifter)
  "quantity_in_note", // mengde/volum/vekt ligger i fritekstnotat i stedet for strukturert felt
  "missing_environment", // miljødata mangler for ingrediensen
  "missing_welfare", // dyrevelferdsdata mangler der velferd er relevant
  "missing_price", // prisdata mangler for ingrediensen
  "unused_equipment", // utstyr/beholder i utstyrslista brukes ikke i stegene
  "missing_equipment", // utstyr brukes i et tilberedingstrinn, men mangler på utstyrslista (R8)
  "unused_ingredient", // ingrediens er oppført, men brukes ikke i noe tilberedningssteg
  "removed_ingredient_in_steps", // et steg nevner en ingrediens som er tatt ut av oppskriften
  "prep_cook_inconsistency", // steg er feilplassert mellom Forberedelser og Tilbereding
  "container_inconsistency", // navngitt mellomlagringsbeholder henger ikke sammen på tvers av stegene
  "missing_kcal_scaling", // energidata finnes, men kcal-skalering er utilgjengelig
  "missing_weight", // linjen har mengde, men den kan ikke regnes om til gram («1 pakke spinat»)
  "missing_servings", // kilden oppgir ikke antall porsjoner, så tallet er et anslag
  "unreviewed_portions", // standardporsjonen er ikke vurdert, eller har et nytt avvik (ADR 20270101-h4x4)
  "missing_ingredient", // kilden eller et steg bruker en ingrediens som ikke står på listen (#769)
  "uncertain_edible_weight", // vekten kan være med bein, skall eller væske, som ikke spises (#868, #910)
  "uncertain_coating", // maten vendes i mel eller strø, og bare noe av det fester seg (#869)
  "uncertain_cooked_amount", // mengden ris eller pasta kan være målt før eller etter koking (#932)
  "source_deviation", // oppskriften avviker fra kilden; registreres av Dev, ikke av kjøringen (#881)
]);
export type ReviewIssueKind = z.infer<typeof ReviewIssueKind>;

/**
 * Problemtyper som bare speiler et datahull i en ingrediens (næring, klima, dyrevelferd, pris) eller
 * følgene av et slikt hull (kcal-skalering). De løses av systemet i agentkøen per ingrediens, ikke per
 * oppskrift, og er derfor aldri et spørsmål til redaktøren (ADR 0190). Om oppskriften er publiserings-
 * klar, avgjøres av de levende ingredienshullene, ikke av disse (ofte foreldede) kortene.
 */
export const DATA_GAP_ISSUE_KINDS: ReadonlySet<ReviewIssueKind> = new Set<ReviewIssueKind>([
  "missing_nutrition",
  "missing_micronutrients",
  "missing_environment",
  "missing_welfare",
  "missing_price",
  "missing_kcal_scaling",
]);

/**
 * Er dette et datahull systemet løser selv (ADR 0190), og ikke et spørsmål til redaktøren? Bare
 * advarsler: en blokker av en slik type (finnes ikke i dag) vises fortsatt, så ingenting som stopper
 * publisering kan skjules.
 */
export function isSystemHandledDataGapIssue(issue: {
  kind: ReviewIssueKind;
  severity: "blocker" | "warning";
}): boolean {
  return issue.severity === "warning" && DATA_GAP_ISSUE_KINDS.has(issue.kind);
}

/**
 * `blocker` stopper publisering og kan ikke avvises bort. `warning` stopper også publisering mens den
 * er åpen, unntatt datahull (ADR 0193, `holdsPublication`), men kan avvises etter vurdering.
 */
export const ReviewIssueSeverity = z.enum(["blocker", "warning"]);
export type ReviewIssueSeverity = z.infer<typeof ReviewIssueSeverity>;

/** Hva issuet peker på. Avgjør hvilke pekere som er påkrevd (se `superRefine`). */
export const ReviewIssueSubjectType = z.enum([
  "recipe_candidate",
  "ingredient",
  "recipe_line",
  "recipe_step",
  "equipment",
  "evidence",
]);
export type ReviewIssueSubjectType = z.infer<typeof ReviewIssueSubjectType>;

export const ReviewIssueStatus = z.enum(["open", "resolved", "dismissed"]);
export type ReviewIssueStatus = z.infer<typeof ReviewIssueStatus>;

export const ReviewIssue = z
  .object({
    /** Deterministisk id (se `deriveReviewIssueId`). */
    id: Id,
    kind: ReviewIssueKind,
    severity: ReviewIssueSeverity,
    subjectType: ReviewIssueSubjectType,
    // Polymorfe pekere – fylles ut etter `subjectType` (håndhevet under):
    /** Eier-kandidaten (de fleste issues oppstår under en kandidats pipeline-kjøring). */
    candidateId: Id.optional(),
    /** Kanonisk/utkast-ingrediens issuet gjelder. */
    ingredientId: Id.optional(),
    /** 0-basert indeks i `Recipe.ingredients` (for `recipe_line`). */
    linePosition: z.number().int().nonnegative().optional(),
    /** 0-basert stegindeks (for `recipe_step`). */
    stepOrder: z.number().int().nonnegative().optional(),
    /** Utstyrsnavnet (for `equipment`). */
    equipmentName: z.string().min(1).optional(),
    /** EvidenceItem-id (for `evidence`). */
    evidenceId: Id.optional(),
    /** Pipeline-kjøringen som oppdaget issuet. */
    provenanceRunId: Id.optional(),
    /** Hvorfor det stoppet – brukerrettet norsk bokmål. */
    explanation: z.string().min(1),
    /** Agentens forslag til løsning, hvis noe. */
    agentSuggestion: z.string().min(1).optional(),
    /** Relevant kontekst-snapshot (vises i review-UI). */
    context: z.record(z.string(), z.unknown()).optional(),
    status: ReviewIssueStatus.default("open"),
    detectedAt: IsoDateTime,
    /** Når problemet først ble funnet på denne linjen. Eldre avgjørelser med samme id gjaldt en annen (#943). */
    firstFoundAt: IsoDateTime.optional(),
  })
  .superRefine((issue, ctx) => {
    const requireField = (present: boolean, path: string, message: string) => {
      if (!present) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
      }
    };
    switch (issue.subjectType) {
      case "recipe_candidate":
        requireField(
          issue.candidateId !== undefined,
          "candidateId",
          "subjectType 'recipe_candidate' krever candidateId.",
        );
        break;
      case "ingredient":
        requireField(
          issue.ingredientId !== undefined,
          "ingredientId",
          "subjectType 'ingredient' krever ingredientId.",
        );
        break;
      case "recipe_line":
        requireField(
          issue.candidateId !== undefined,
          "candidateId",
          "subjectType 'recipe_line' krever candidateId.",
        );
        requireField(
          issue.linePosition !== undefined,
          "linePosition",
          "subjectType 'recipe_line' krever linePosition.",
        );
        break;
      case "recipe_step":
        requireField(
          issue.candidateId !== undefined,
          "candidateId",
          "subjectType 'recipe_step' krever candidateId.",
        );
        requireField(
          issue.stepOrder !== undefined,
          "stepOrder",
          "subjectType 'recipe_step' krever stepOrder.",
        );
        break;
      case "equipment":
        requireField(
          issue.candidateId !== undefined,
          "candidateId",
          "subjectType 'equipment' krever candidateId.",
        );
        requireField(
          issue.equipmentName !== undefined,
          "equipmentName",
          "subjectType 'equipment' krever equipmentName.",
        );
        break;
      case "evidence":
        requireField(
          issue.evidenceId !== undefined,
          "evidenceId",
          "subjectType 'evidence' krever evidenceId.",
        );
        break;
    }
  });
export type ReviewIssue = z.infer<typeof ReviewIssue>;

/** Folder et utstyrsnavn til en stabil, id-trygg nøkkel (diakritikk-uavhengig, kun a-z0-9 og bindestrek). */
function equipmentKey(name: string): string {
  return foldDiacritics(name.toLowerCase())
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Bygger en DETERMINISTISK issue-id fra diskriminantene. Samme problem på samme mål gir alltid samme
 * id, slik at en `ReviewResolution` forblir koblet på tvers av re-kjøringer (jf. deterministiske
 * ingrediens-slugger). Pekere som ikke er satt, utelates fra nøkkelen.
 */
export function deriveReviewIssueId(parts: {
  kind: ReviewIssueKind;
  candidateId?: string;
  ingredientId?: string;
  linePosition?: number;
  stepOrder?: number;
  equipmentName?: string;
  /** Beholder-id (for `container_inconsistency`): flere beholdere kan feile på samme steg. */
  containerId?: string;
  evidenceId?: string;
  /**
   * Ekstra diskriminant når (kind, mål) ikke er unikt alene – f.eks. `container_inconsistency` der
   * SAMME beholder på SAMME steg kan gi to ulike delfeil (`duplicate_introduction` + `unused_container`).
   * Uten den ville de to fått samme id, og én resolusjon ville skjult begge.
   */
  discriminator?: string;
}): string {
  const segments = [
    parts.candidateId,
    parts.ingredientId,
    parts.kind,
    parts.linePosition !== undefined ? `line${parts.linePosition}` : undefined,
    parts.stepOrder !== undefined ? `step${parts.stepOrder}` : undefined,
    parts.equipmentName ? equipmentKey(parts.equipmentName) : undefined,
    parts.containerId ? equipmentKey(parts.containerId) : undefined,
    parts.evidenceId,
    parts.discriminator ? equipmentKey(parts.discriminator) : undefined,
  ].filter((segment): segment is string => segment !== undefined && segment.length > 0);
  return `issue-${segments.join("-")}`;
}

/** Åpne issues (review-køen). Ren funksjon. */
export function openReviewIssues(issues: readonly ReviewIssue[]): ReviewIssue[] {
  return issues.filter((issue) => issue.status === "open");
}

/** Issues for én kandidat. Ren funksjon. */
export function reviewIssuesForCandidate(
  issues: readonly ReviewIssue[],
  candidateId: string,
): ReviewIssue[] {
  return issues.filter((issue) => issue.candidateId === candidateId);
}

/** Problemer som kan avgjøres også når oppskriften er publisert (`acceptsReviewDecision`). */
const DECIDABLE_AFTER_PUBLICATION: ReadonlySet<ReviewIssueKind> = new Set<ReviewIssueKind>([
  "missing_servings",
  "unreviewed_portions",
  "ill_defined_quantity",
  "missing_weight",
  "missing_ingredient",
  "uncertain_ingredient_match",
  "uncertain_edible_weight",
  "uncertain_coating",
  "uncertain_cooked_amount",
  "source_deviation",
]);

/**
 * Kan et problem avgjøres nå, så oppskriften kjøres gjennom gaten på nytt? Ja når oppskriften venter på
 * vurdering. Noen problemer kan også avgjøres for en oppskrift som ble ferdig før regelen kom: manglende
 * porsjoner (holdes ute av katalogen til anslaget er godkjent, `hasUndecidedServings`, #674), en linje
 * uten mengde (stekefett, #728), en linje uten vekt («1 bunt persille», #582), en vekt som kan være med
 * bein (#868), panering der noe blir igjen (#869), og en feil ingrediens, manglende linje eller et annet avvik fra kilden som oppdages etterpå
 * (#769, #787, #881). Ren funksjon.
 */
export function acceptsReviewDecision(
  candidateStatus: string | undefined,
  issue: Pick<ReviewIssue, "kind">,
): boolean {
  return (
    candidateStatus === "needs_review" ||
    (candidateStatus === "published" && DECIDABLE_AFTER_PUBLICATION.has(issue.kind))
  );
}

// ── ReviewResolution: admins beslutning om ett issue (lagres i Supabase) ──

export const ReviewResolutionAction = z.enum([
  "choose_match", // velg en kanonisk ingrediens (uncertain_ingredient_match)
  "enter_data", // admin la inn data via fritekst (manual_nutrition, missing_environment/welfare/price)
  "borrow_data", // lån næring fra en lignende ingrediens (borrowed_nutrition)
  "set_quantity", // tildel en tydelig mengde (ill_defined_quantity, quantity_in_note, optional_ingredient)
  "accept_unspecified", // godta linjen uten mengde etter en redaksjonell regel (ill_defined_quantity, ADR 0184)
  "incorporate_subrecipe", // admin oppga en underoppskrift som skal flettes inn (composite_ingredient)
  "link_subrecipe", // admin koblet linjen til en publisert underoppskrift (composite_ingredient, ADR 0121)
  "edit_steps", // admin rettet steg/utstyr (unused_equipment, prep_cook_inconsistency)
  "set_edible_weight", // avgjør hvor mye av den oppgitte vekten som spises (uncertain_edible_weight, #868)
  "set_coating", // avgjør hvilke linjer som er panering (uncertain_coating, #869)
  "correct_from_source", // rett notat, mengde og/eller steg etter kildens ord (source_deviation, #881)
  "add_ingredient", // legg til en linje kilden har, men som mangler (missing_ingredient, #769)
  "set_servings", // sett et anslått antall porsjoner når kilden ikke oppgir det (missing_servings, #674)
  "set_portions", // vurder standardporsjonen og hva retten spises med (unreviewed_portions)
  "remove", // fjern den aktuelle linjen/ingrediensen
  "requeue", // send korrigert kandidat tilbake gjennom pipelinen
  "dismiss", // kvitter ut – ingen endring nødvendig (f.eks. «ikke relevant»)
]);
export type ReviewResolutionAction = z.infer<typeof ReviewResolutionAction>;

export const ReviewResolution = z
  .object({
    id: Id,
    /** ReviewIssue-id-en denne beslutningen gjelder (tekst-referanse til fil-issuet, ikke FK). */
    issueId: Id,
    action: ReviewResolutionAction,
    /** Admins fritekst-input (påkrevd for data-/innflettings-handlinger). */
    freeText: z.string().min(1).optional(),
    /** Strukturert valg (f.eks. `{ matchedIngredientId }`, `{ displayQuantity, displayUnit }`). */
    structuredPayload: z.record(z.string(), z.unknown()).optional(),
    /** Hvem som tok avgjørelsen (valgfri mens admin er uautentisert). */
    reviewedBy: z.string().min(1).optional(),
    notes: z.string().min(1).optional(),
    createdAt: IsoDateTime,
    updatedAt: IsoDateTime,
  })
  .superRefine((resolution, ctx) => refineResolutionPayload(resolution, ctx));
export type ReviewResolution = z.infer<typeof ReviewResolution>;

/**
 * Felles håndheving av handlings-spesifikke payload-krav: data-/innflettings-handlinger krever
 * `freeText`, strukturerte valg krever `structuredPayload`. Brukes av både `ReviewResolution` og
 * `ReviewResolutionAuditEntry` (ADR 0122), slik at en audit-snapshot ikke kan lagres som gyldig uten
 * det den faktisk effektuerte – ellers ville loggen ikke fanget hva som ble anvendt/angret.
 */
function refineResolutionPayload(
  value: {
    action: ReviewResolutionAction;
    freeText?: string;
    structuredPayload?: Record<string, unknown>;
  },
  ctx: z.RefinementCtx,
): void {
  const needsFreeText: ReviewResolutionAction[] = [
    "enter_data",
    "borrow_data",
    "incorporate_subrecipe",
  ];
  const needsStructured: ReviewResolutionAction[] = [
    "choose_match",
    "set_quantity",
    "set_edible_weight",
    "set_coating",
    "correct_from_source",
    "add_ingredient",
    "set_servings",
    "set_portions",
    "edit_steps",
    "link_subrecipe",
  ];
  if (needsFreeText.includes(value.action) && value.freeText === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["freeText"],
      message: `handlingen '${value.action}' krever freeText.`,
    });
  }
  if (needsStructured.includes(value.action) && value.structuredPayload === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["structuredPayload"],
      message: `handlingen '${value.action}' krever structuredPayload.`,
    });
  }
}

/**
 * Hvilke resolusjons-handlinger admin faktisk kan VELGE for et issue av en gitt type – avgrenset til
 * de handlingene apply-laget (`planReviewResolutions`) faktisk EFFEKTUERER, slik at admin aldri tilbys
 * et valg som stille hoppes over. Holdes i synk med apply-laget:
 *  - mengde-linjeissues (optional/uspesifisert/mengde-i-notat): sett mengde, fjern linja, avvis, kjør på nytt;
 *  - feilplassert steg, eller steg som nevner en fjernet ingrediens: rett steg (primær), avvis, kjør på nytt;
 *  - ubrukt utstyr: rett steg (beskriv bruken) ELLER fjern utstyret, avvis, kjør på nytt;
 *  - manglende vekt: sett mengden med vekten kilden oppgir, kjør på nytt;
 *  - ubrukt ingrediens: fjern linja, avvis, kjør på nytt;
 *  - manglende data (miljø/pris/velferd/næring): legg inn data (kildebelagt), avvis, kjør på nytt;
 *  - porsjoner som ikke står i kilden: sett et anslag, kjør på nytt;
 *  - porsjoner som ikke er vurdert: vurder dem;
 *  - sammensatt ingrediens: flett inn underoppskrift (legges i innboksen), avvis, kjør på nytt;
 *  - vekt som kan være med bein, skall eller væske: avgjør hvor mye av den som spises;
 *  - panering: avgjør hvilke linjer som er maten, melet og strøet;
 *  - ris eller pasta som kan være målt før eller etter koking: samme mengde, med svaret (`measuredAs`);
 *  - avvik fra kilden: rett notat, mengde og/eller steg etter kildens ord;
 *  - manglende ingrediens: legg til linjen, rett steg, avvis, kjør på nytt;
 *  - usikker ingrediens-match: velg en annen ingrediens, eller bekreft den linjen har;
 *  - alt annet: kun avvis / kjør på nytt inntil deres egne
 *    effektuerings-handlinger kobles på.
 * Første element er den naturlige PRIMÆRhandlingen (brukes som standardvalg i skjemaet). Ren funksjon.
 */
export function resolutionActionsForIssueKind(kind: ReviewIssueKind): ReviewResolutionAction[] {
  switch (kind) {
    case "uncertain_ingredient_match":
      // En blokker: velg riktig ingrediens, eller den linjen alt har for å bekrefte koblingen (#713). En
      // ny kjøring alene endrer ikke sikkerheten, så den ville bare gitt det samme problemet igjen.
      return ["choose_match"];
    case "ill_defined_quantity":
      return ["set_quantity", "accept_unspecified", "remove", "dismiss", "requeue"];
    case "optional_ingredient":
    case "quantity_in_note":
      return ["set_quantity", "remove", "dismiss", "requeue"];
    case "removed_ingredient_in_steps":
    case "prep_cook_inconsistency":
    case "container_inconsistency":
      // Beholder-koblingen rettes ved å redigere stegteksten (navngi/fylle beholderen konsistent).
      return ["edit_steps", "dismiss", "requeue"];
    case "unused_equipment":
      return ["edit_steps", "remove", "dismiss", "requeue"];
    case "missing_equipment":
      // Utstyret brukes i et trinn men mangler på lista (R8): rett steg/utstyrsliste (primær),
      // avvis, eller kjør på nytt (stegene re-genereres med komplett utstyrsliste).
      return ["edit_steps", "dismiss", "requeue"];
    case "unused_ingredient":
      return ["remove", "dismiss", "requeue"];
    case "missing_environment":
    case "missing_price":
    case "missing_welfare":
      return ["enter_data", "dismiss", "requeue"];
    case "missing_nutrition":
      // Næring kan legges inn kildebelagt ELLER lånes fra en lignende ingrediens (lavere confidence).
      return ["enter_data", "borrow_data", "dismiss", "requeue"];
    case "borrowed_nutrition":
      return ["borrow_data", "dismiss", "requeue"];
    case "composite_ingredient":
      // Lenk til en publisert underoppskrift (primær, prinsipp-8-fiksen når den finnes), ELLER flett inn
      // underoppskriftens tekst (oppretter den i innboksen når den ikke finnes ennå), avvis, kjør på nytt.
      return ["link_subrecipe", "incorporate_subrecipe", "dismiss", "requeue"];
    case "missing_weight":
      // En blokker: vekten må komme fra kilden, eller fra et kildebelagt faktum om ingrediensen (ny kjøring).
      // Linjen kan ikke fjernes herfra: da ville ingrediensen blitt borte i stedet for å få vekt.
      // Er ingrediensen en egen rett vi har oppskrift på, får den vekt og råvarer derfra (#758).
      return ["set_quantity", "link_subrecipe", "requeue"];
    case "missing_ingredient":
      return ["add_ingredient", "edit_steps", "dismiss", "requeue"];
    case "uncertain_edible_weight":
      // En blokker: spises alt, sier avgjørelsen det (andel 1), så neste kjøring ikke spør igjen.
      return ["set_edible_weight"];
    case "uncertain_coating":
      // En blokker: er det ikke panering, sier avgjørelsen det, så neste kjøring ikke spør igjen.
      return ["set_coating"];
    case "uncertain_cooked_amount":
      // En blokker: svaret (`measuredAs`) følger mengden, så neste kjøring ikke spør igjen.
      return ["set_quantity"];
    case "source_deviation":
      // En blokker: Dev har funnet avviket i kilden. Er det registrert feil, tas det ut igjen i en PR.
      return ["correct_from_source"];
    case "missing_servings":
      // En blokker: den kan ikke avvises. Et anslag settes med uavhengig kontroll og vises merket.
      return ["set_servings", "requeue"];
    case "unreviewed_portions":
      // En blokker: er kildens antall greit, sier vurderingen det, så neste kjøring ikke spør igjen.
      return ["set_portions"];
    default:
      return ["dismiss", "requeue"];
  }
}

// ── ReviewResolutionAuditEntry: uforanderlig hendelses-spor for review-beslutninger (ADR 0122) ──

/** `applied` = resolusjon avgitt/erstattet; `undone` = resolusjon angret. */
export const ReviewAuditEvent = z.enum(["applied", "undone"]);
export type ReviewAuditEvent = z.infer<typeof ReviewAuditEvent>;

/**
 * En uforanderlig audit-hendelse for en review-resolusjon (ADR 0122). `review_resolutions` holder
 * gjeldende beslutning (én rad per issue); denne loggen er det fullstendige hendelses-sporet ved siden
 * av, slik at angre ikke lenger sletter sporløst og overskriving ikke mister historikk.
 *
 * Raden bærer et SNAPSHOT av resolusjonen hendelsen gjelder (`action` + valgfri input), slik at loggen
 * er lesbar uten å slå opp den (kanskje slettede) `review_resolutions`-raden.
 */
export const ReviewResolutionAuditEntry = z
  .object({
    /** Audit-radens egen id (UUID i produksjon). */
    id: Id,
    /** ReviewIssue-id-en beslutningen gjaldt (tekst-referanse til fil-issuet, ikke FK). */
    issueId: Id,
    /** Eier-kandidaten, for å filtrere historikk per oppskrift. */
    candidateId: Id.optional(),
    event: ReviewAuditEvent,
    /** Snapshot: handlingen resolusjonen hadde. */
    action: ReviewResolutionAction,
    /** Snapshot: admins fritekst-input, hvis noen. */
    freeText: z.string().min(1).optional(),
    /** Snapshot: strukturert valg, hvis noe. */
    structuredPayload: z.record(z.string(), z.unknown()).optional(),
    /** Snapshot: hvem som tok avgjørelsen (best-effort; admin er ofte uautentisert). */
    reviewedBy: z.string().min(1).optional(),
    /** Snapshot: admins notat, hvis noe. */
    notes: z.string().min(1).optional(),
    /** Når hendelsen ble registrert. */
    recordedAt: IsoDateTime,
  })
  .superRefine((entry, ctx) => refineResolutionPayload(entry, ctx));
export type ReviewResolutionAuditEntry = z.infer<typeof ReviewResolutionAuditEntry>;

/** Resolusjons-snapshotet en audit-hendelse bygges fra (delmengde av `ReviewResolution`-feltene). */
export interface ReviewResolutionSnapshot {
  issueId: string;
  action: ReviewResolutionAction;
  candidateId?: string;
  freeText?: string;
  structuredPayload?: Record<string, unknown>;
  reviewedBy?: string;
  notes?: string;
}

/**
 * Bygger en validert `ReviewResolutionAuditEntry` fra en resolusjons-snapshot og en hendelse. Tomme/
 * blanke fritekstfelt utelates (samme mønster som `buildReviewResolution`). Kaster `ZodError` ved
 * ugyldig input. Ren funksjon.
 */
export function buildReviewAuditEntry(
  snapshot: ReviewResolutionSnapshot,
  event: ReviewAuditEvent,
  opts: { id: string; now: string },
): ReviewResolutionAuditEntry {
  const candidateId = snapshot.candidateId?.trim() || undefined;
  const freeText = snapshot.freeText?.trim() || undefined;
  const reviewedBy = snapshot.reviewedBy?.trim() || undefined;
  const notes = snapshot.notes?.trim() || undefined;
  return ReviewResolutionAuditEntry.parse({
    id: opts.id,
    issueId: snapshot.issueId,
    ...(candidateId ? { candidateId } : {}),
    event,
    action: snapshot.action,
    ...(freeText ? { freeText } : {}),
    ...(snapshot.structuredPayload ? { structuredPayload: snapshot.structuredPayload } : {}),
    ...(reviewedBy ? { reviewedBy } : {}),
    ...(notes ? { notes } : {}),
    recordedAt: opts.now,
  });
}

/**
 * Audit-hendelsene for ett issue, NYESTE først. Ren funksjon (sorterer en kopi).
 *
 * Sorterer på PARSET tidspunkt (instant), ikke leksikografisk: `IsoDateTime` tillater offset, så
 * to strenger med ulik offset kan ellers sorteres feil (f.eks. `...+02:00` ville sortert «nyere» enn
 * et tidligere UTC-tidspunkt). Lik instant faller tilbake til streng-sammenligning for stabilitet.
 */
export function auditEntriesForIssue(
  entries: readonly ReviewResolutionAuditEntry[],
  issueId: string,
): ReviewResolutionAuditEntry[] {
  return entries
    .filter((entry) => entry.issueId === issueId)
    .slice()
    .sort((a, b) => {
      const delta = Date.parse(b.recordedAt) - Date.parse(a.recordedAt);
      return delta !== 0 ? delta : b.recordedAt.localeCompare(a.recordedAt);
    });
}

/** Linjen et valg ble gjort for: ingrediensen den hadde da, og kildelinjene bak den. */
const MatchChoiceLine = z.object({
  ingredientId: Id.optional(),
  sourceLines: z.array(z.string()).optional(),
});
type MatchChoiceLine = z.infer<typeof MatchChoiceLine>;

/**
 * `structuredPayload` for `choose_match`: den valgte ingrediensen, bundet til linjen den ble valgt for.
 * `variety` er sorten kilden navngir («serrano») når ingrediensen er mer generell; den vises i notatet.
 */
export function matchChoicePayload(
  matchedIngredientId: string,
  { ingredientId, sourceLines }: MatchChoiceLine,
  variety?: string,
): Record<string, unknown> {
  return {
    matchedIngredientId,
    ...(variety !== undefined ? { variety } : {}),
    line: { ingredientId, ...(sourceLines ? { sourceLines } : {}) },
  };
}

/** `structuredPayload` for `set_edible_weight`: avgjørelsen, bundet til linjen den ble tatt for. */
export function edibleWeightPayload(
  { fraction, foodId, productEan }: LineEdibleWeight,
  { ingredientId, sourceLines }: MatchChoiceLine,
): Record<string, unknown> {
  return {
    fraction,
    ...(foodId !== undefined ? { foodId } : {}),
    ...(productEan !== undefined ? { productEan } : {}),
    line: { ingredientId, ...(sourceLines ? { sourceLines } : {}) },
  };
}

/** `structuredPayload` for `set_edible_weight` om kokevann (#1121), bundet til linjen på samme måte. */
export function cookingWaterPayload(
  cookingWater: DecidedCookingWater,
  { ingredientId, sourceLines }: MatchChoiceLine,
): Record<string, unknown> {
  return { cookingWater, line: { ingredientId, ...(sourceLines ? { sourceLines } : {}) } };
}

/** `structuredPayload` for `correct_from_source`: rettelsen og kildens ord, bundet til linjen når det er en. */
export function sourceCorrectionPayload(
  correction: SourceCorrection,
  sourceText: string,
  line: MatchChoiceLine | undefined,
): Record<string, unknown> {
  return {
    ...correction,
    sourceText,
    ...(line
      ? {
          line: {
            ingredientId: line.ingredientId,
            ...(line.sourceLines ? { sourceLines: line.sourceLines } : {}),
          },
        }
      : {}),
  };
}

/**
 * Binder en avgjørelse til linjen den ble tatt for (#943). Alle handlinger på en ingredienslinje bindes, også
 * de uten egne verdier (`remove`, `dismiss`), for id-en til problemet er bare et linjenummer.
 */
export function bindPayloadToLine(
  payload: Record<string, unknown> | undefined,
  { ingredientId, sourceLines }: MatchChoiceLine,
): Record<string, unknown> {
  return { ...payload, line: { ingredientId, ...(sourceLines ? { sourceLines } : {}) } };
}

/** Linjen problemet gjelder, slik det ble funnet. */
function issueLine(issue: Pick<ReviewIssue, "ingredientId" | "context">): MatchChoiceLine {
  const context = MatchChoiceLine.safeParse(issue.context);
  return {
    ingredientId: issue.ingredientId,
    sourceLines: context.success ? context.data.sourceLines : undefined,
  };
}

/** Samme ingrediens, og samme kildelinjer når begge har dem. */
function isSameLine(a: MatchChoiceLine, b: MatchChoiceLine): boolean {
  return (
    a.ingredientId === b.ingredientId &&
    (a.sourceLines === undefined ||
      b.sourceLines === undefined ||
      sameLines(a.sourceLines, b.sourceLines))
  );
}

/** Skriver beslutningen hele fremgangsmåten på nytt? To slike på samme oppskrift overskriver hverandre. */
export function rewritesSteps(
  resolution: Pick<ReviewResolution, "action" | "structuredPayload">,
): boolean {
  return (
    resolution.action === "edit_steps" ||
    (resolution.action === "correct_from_source" &&
      resolution.structuredPayload?.["steps"] !== undefined)
  );
}

/**
 * Gjelder valget denne linjen? Issue-id-er bygger på linjens posisjon, så en fjernet linje
 * eller en ny kanonisering kan gi id-en til en annen linje. Da må linjen vurderes på nytt (#713).
 * Kildelinjene sammenlignes når begge sider har dem; et valg uten linje (lagret før #713) gjelder.
 */
export function matchChoiceAppliesTo(
  payload: Record<string, unknown> | undefined,
  line: MatchChoiceLine,
): boolean {
  if (payload?.["line"] === undefined) return true;
  const chosenFor = MatchChoiceLine.safeParse(payload["line"]);
  return chosenFor.success && isSameLine(chosenFor.data, line);
}

/**
 * Ble beslutningen tatt før problemet ble åpnet på nytt (`context.reopenedAt`)? Da er den vraket, og
 * problemet må avgjøres igjen. Raden blir stående til den nye beslutningen erstatter den (#728).
 */
export function decidedBeforeReopening(
  resolution: Pick<ReviewResolution, "updatedAt">,
  issue: Pick<ReviewIssue, "context">,
): boolean {
  const reopenedAt = IsoDateTime.safeParse(issue.context?.["reopenedAt"]);
  return reopenedAt.success && Date.parse(resolution.updatedAt) < Date.parse(reopenedAt.data);
}

/**
 * Gjelder den lagrede beslutningen fortsatt problemet, eller ble den tatt for en annen linje eller vraket?
 * Id-en til et problem på en ingredienslinje er et linjenummer, som en annen ingrediens kan ha overtatt (#943).
 * Et manglende fett har samme id i hver kjøring. Finnes det på nytt etter at en beslutning er tatt i bruk,
 * mangler det noe annet, så en eldre beslutning gjelder ikke (#769). Det samme gjelder et nytt avvik i porsjonen.
 */
export function resolutionAppliesToIssue(
  resolution: Pick<ReviewResolution, "action" | "structuredPayload" | "updatedAt">,
  issue: Pick<ReviewIssue, "kind" | "ingredientId" | "context" | "detectedAt" | "firstFoundAt">,
): boolean {
  if (decidedBeforeReopening(resolution, issue)) return false;
  if (
    (issue.kind === "missing_ingredient" || issue.kind === "unreviewed_portions") &&
    Date.parse(resolution.updatedAt) < Date.parse(issue.detectedAt)
  ) {
    return false;
  }
  // Rollene i en panering gjelder flere linjer, så alle må være de samme, ikke bare den problemet står på.
  if (resolution.action === "set_coating") {
    return coatingDecisionApplies(resolution.structuredPayload, issue.context);
  }
  // Avgjørelser fra før #943 sier ikke hvilken linje de gjelder. De er da for problemet som hadde id-en før.
  if (resolution.structuredPayload?.["line"] === undefined) {
    return (
      issue.firstFoundAt === undefined ||
      Date.parse(resolution.updatedAt) >= Date.parse(issue.firstFoundAt)
    );
  }
  return matchChoiceAppliesTo(resolution.structuredPayload, issueLine(issue));
}

/**
 * Åpne issues uten en beslutning ennå – den faktiske admin-køen, som join mellom fil-issues og
 * Supabase-resolusjoner («filer som innboks, Supabase som fasit»). Ren funksjon.
 */
export function pendingReviewIssues(
  issues: readonly ReviewIssue[],
  resolutions: readonly ReviewResolution[],
): ReviewIssue[] {
  const byIssue = new Map(resolutions.map((resolution) => [resolution.issueId, resolution]));
  return issues.filter((issue) => {
    const resolution = byIssue.get(issue.id);
    return (
      issue.status === "open" &&
      (resolution === undefined || !resolutionAppliesToIssue(resolution, issue))
    );
  });
}

/**
 * Holder dette problemet oppskriften tilbake fra publisering? (ADR 0193) Samme regel for alle
 * oppskrifter: ALLE åpne problemer holder igjen – blokkere og advarsler (ubrukt utstyr, ubrukt
 * ingrediens, uklar beholder …) – unntatt datahull systemet løser selv (ADR 0190). Datahullene sjekkes
 * levende mot databasen når oppskriften gjøres synlig, ikke fra det foreldede issue-artefaktet.
 * En avvist (`dismissed`) eller løst advarsel holder ikke igjen. Ren funksjon.
 */
export function holdsPublication(issue: ReviewIssue): boolean {
  return issue.status === "open" && !isSystemHandledDataGapIssue(issue);
}

/**
 * Åpne problemer i selve issue-artefaktet som holder publisering tilbake (`holdsPublication`) –
 * UAVHENGIG av om admin har lagret en resolusjon i Supabase.
 *
 * Dette er signalet for overstyrings-gaten ved godkjenning (ADR 0148) og for publiseringsgaten (ADR
 * 0193). Admins godkjenning av en `needs_review`-kandidat OMGÅR publiseringsgaten: `applyRecipeReviews`
 * (ADR 0082) publiserer oppskriftsFILA SOM DEN ER. En lagret resolusjon (f.eks. `set_quantity`)
 * materialiseres derimot først i fila når `apply-review-issues` kjører og review-steget re-detekterer.
 * En lagret, men IKKE anvendt resolusjon skal derfor IKKE skjule advarselen – ellers kunne admin
 * godkjenne og publisere en fortsatt ukorrigert oppskrift (Codex P1). Signalet må derfor leses fra
 * artefaktets egen status, ikke fra Supabase-resolusjonene. Ren funksjon.
 */
export function openBlockerIssues(issues: readonly ReviewIssue[]): ReviewIssue[] {
  return issues.filter(holdsPublication);
}

/**
 * Det et problem faktisk gjelder: hva, hvor og hvilken tekst. Id-en alene er ikke nok, fordi den bygger
 * på posisjon (linje/steg), og posisjonene forskyves når en linje fjernes eller stegene skrives om.
 */
function reviewIssueSubjectKey(issue: ReviewIssue): string {
  return JSON.stringify([
    issue.id,
    issue.subjectType,
    issue.ingredientId ?? null,
    issue.linePosition ?? null,
    issue.stepOrder ?? null,
    issue.equipmentName ?? null,
    issue.evidenceId ?? null,
    issue.explanation,
  ]);
}

/**
 * Bærer en avvisning videre når review-steget finner NØYAKTIG det samme problemet på nytt (ADR 0193).
 * En advarsel som er avvist (av agent med kontroll, eller redaktør) og som finnes igjen med samme id,
 * samme gjenstand (ingrediens, linje, steg, utstyr) og samme forklaring, beholder `dismissed` i stedet
 * for å holde oppskriften igjen i det uendelige. Har noe flyttet seg inn på samme posisjon (en annen
 * ingrediens på linje 1), er det et nytt problem som skal vurderes. Gjelder bare ADVARSLER: en blokker
 * kan ikke avvises bort (den må rettes), så den forblir åpen. Ren funksjon; rekkefølgen og alle andre
 * felt kommer fra den nye deteksjonen.
 */
export function carryOverDismissedWarnings(
  detected: readonly ReviewIssue[],
  previous: readonly ReviewIssue[],
): ReviewIssue[] {
  const dismissed = new Map(
    previous
      .filter((issue) => issue.status === "dismissed" && issue.severity === "warning")
      .map((issue) => [reviewIssueSubjectKey(issue), issue]),
  );
  return detected.map((issue) => {
    if (issue.severity !== "warning" || issue.status !== "open") return issue;
    const before = dismissed.get(reviewIssueSubjectKey(issue));
    return before && isSameLine(issueLine(before), issueLine(issue))
      ? { ...issue, status: "dismissed" }
      : issue;
  });
}

/**
 * Gir problemene på ingredienslinjer det som trengs for å kjenne dem igjen i neste kjøring (#943): kildelinjene
 * bak linjen, og når problemet først ble funnet på den. Sto samme problem på samme linje i forrige kjøring,
 * følger tidspunktet med. Sto det en annen ingrediens der, eller ingenting, er problemet nytt, og en eldre
 * avgjørelse med samme id gjelder ikke (`resolutionAppliesToIssue`). Ren funksjon.
 */
export function trackIssueLines(
  detected: readonly ReviewIssue[],
  previous: readonly ReviewIssue[],
  ingredients: readonly SourcedLine[],
): ReviewIssue[] {
  const previousById = new Map(previous.map((issue) => [issue.id, issue]));
  return detected.map((found) => {
    if (found.linePosition === undefined) return found;
    const sourceLines = ingredients[found.linePosition]?.sourceLines;
    const issue: ReviewIssue = sourceLines
      ? { ...found, context: { ...found.context, sourceLines: [...sourceLines] } }
      : found;
    const before = previousById.get(issue.id);
    const firstFoundAt =
      before && isSameLine(issueLine(before), issueLine(issue))
        ? before.firstFoundAt
        : issue.detectedAt;
    return firstFoundAt === undefined ? issue : { ...issue, firstFoundAt };
  });
}

/**
 * Finner kjøringen selv et spørsmål som er åpnet på nytt, arver funnet tidspunktet. Ellers ville den gamle,
 * vrakede avgjørelsen blitt gyldig igjen (`decidedBeforeReopening`). Det seneste tidspunktet gjelder. Har en
 * annen linje overtatt id-en, er det ikke det samme spørsmålet, og ingenting arves.
 */
export function inheritReopenedAt(
  detected: readonly ReviewIssue[],
  previous: readonly ReviewIssue[],
): ReviewIssue[] {
  const reopenedAtOf = (issue: ReviewIssue) =>
    IsoDateTime.safeParse(issue.context?.["reopenedAt"]).data;
  const previousById = new Map(previous.map((issue) => [issue.id, issue]));
  return detected.map((issue) => {
    const earlier = previousById.get(issue.id);
    if (!earlier || !isSameLine(issueLine(earlier), issueLine(issue))) return issue;
    const before = reopenedAtOf(earlier);
    const own = reopenedAtOf(issue);
    if (before === undefined || (own && Date.parse(own) >= Date.parse(before))) return issue;
    return { ...issue, context: { ...issue.context, reopenedAt: before } };
  });
}

/** Problemer som registreres for hånd. Kjøringen finner dem ikke, så de må bæres videre. */
const REGISTERED_ISSUE_KINDS: ReadonlySet<ReviewIssueKind> = new Set<ReviewIssueKind>([
  "source_deviation",
]);

const sameLines = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

interface SourcedLine {
  ingredientId: string;
  sourceLines?: readonly string[] | undefined;
}

/**
 * Linjen et registrert problem gjelder: den med samme ingrediens og kildelinjer, ellers den med samme
 * kildelinjer, ellers den med samme ingrediens. `undefined` når ingen linje passer, eller når flere passer like
 * godt. Linjenummeret alene er ikke nok: en annen linje kan ha overtatt plassen. Ren funksjon.
 */
export function registeredIssuePosition(
  issue: Pick<ReviewIssue, "ingredientId" | "context">,
  ingredients: readonly SourcedLine[],
): number | undefined {
  const sourceLines = issue.context?.["sourceLines"];
  const byIngredient = (line: SourcedLine) => line.ingredientId === issue.ingredientId;
  const bySource = (line: SourcedLine) =>
    sourceLines !== undefined && sameLines(line.sourceLines, sourceLines);
  for (const matches of [
    (line: SourcedLine) => byIngredient(line) && bySource(line),
    bySource,
    byIngredient,
  ]) {
    const found = ingredients.flatMap((line, position) => (matches(line) ? [position] : []));
    if (found.length === 1) return found[0];
  }
  return undefined;
}

/**
 * Registrerte problemer fra forrige kjøring, som den nye problemlista må ha med (#881). Et løst problem
 * beholdes også: da følger begrunnelsen med til kontrollene i senere kjøringer. Er kilden lest på nytt siden
 * (`sourceRefetchedAt`), er rettelsen borte, så problemet åpnes igjen. Et åpent problem følger linjen sin
 * hvis linjenummeret er endret. Finnes ikke linjen, eller er det tvetydig hvilken det er, blir problemet
 * stående og holder oppskriften igjen, men ingen rettelse godtas for linjen som står der nå.
 * Ren funksjon.
 */
export function carryOverRegisteredIssues(
  previous: readonly ReviewIssue[],
  ingredients: readonly SourcedLine[],
  sourceRefetchedAt: string | undefined,
): ReviewIssue[] {
  return previous
    .filter((issue) => REGISTERED_ISSUE_KINDS.has(issue.kind))
    .map((issue) => {
      const reopenedAt = IsoDateTime.safeParse(issue.context?.["reopenedAt"]);
      const seenAt = Math.max(
        Date.parse(issue.detectedAt),
        reopenedAt.success ? Date.parse(reopenedAt.data) : 0,
      );
      const reread = sourceRefetchedAt !== undefined && Date.parse(sourceRefetchedAt) > seenAt;
      if (issue.status !== "open" && !reread) return issue;
      const current: ReviewIssue = {
        ...issue,
        status: "open",
        ...(reread ? { context: { ...issue.context, reopenedAt: sourceRefetchedAt } } : {}),
      };
      if (current.linePosition === undefined) return current;
      const linePosition = registeredIssuePosition(current, ingredients);
      const line = linePosition === undefined ? undefined : ingredients[linePosition];
      if (line === undefined) return current;
      return {
        ...current,
        linePosition,
        ingredientId: line.ingredientId,
        context: {
          ...current.context,
          ...(line.sourceLines ? { sourceLines: [...line.sourceLines] } : {}),
        },
      };
    });
}

/**
 * Spørsmål som er åpnet på nytt for hånd og fortsatt venter på svar. Kjøringen finner dem ikke selv, fordi den
 * gamle avgjørelsen alt står på linjene (en panering der alle har en rolle, #919). De bæres derfor videre til
 * de er besvart. Er kilden lest på nytt etterpå, er avgjørelsen borte fra linjene, og kjøringen finner det
 * som fortsatt er uavklart. Finnes ikke linjen, blir spørsmålet stående og holder oppskriften igjen.
 * Ren funksjon.
 */
export function carryOverReopenedIssues(
  previous: readonly ReviewIssue[],
  detected: readonly ReviewIssue[],
  ingredients: readonly SourcedLine[],
  sourceRefetchedAt: string | undefined,
): ReviewIssue[] {
  const alreadyFound = (issue: ReviewIssue) =>
    detected.some(
      ({ id, kind, linePosition }) =>
        id === issue.id ||
        (kind === issue.kind && linePosition !== undefined && linePosition === issue.linePosition),
    );
  return previous
    .filter((issue) => {
      const reopenedAt = IsoDateTime.safeParse(issue.context?.["reopenedAt"]);
      return (
        issue.status === "open" &&
        !REGISTERED_ISSUE_KINDS.has(issue.kind) &&
        reopenedAt.success &&
        (sourceRefetchedAt === undefined ||
          Date.parse(reopenedAt.data) > Date.parse(sourceRefetchedAt))
      );
    })
    .map((issue) => {
      // Et svar bindes til linjene slik de er nå, så de følger med på nytt (`coatingDecisionApplies`).
      const lines =
        issue.context?.["lines"] === undefined ? undefined : coatingContextLines(ingredients);
      const own = issue.linePosition === undefined ? undefined : ingredients[issue.linePosition];
      if (issue.linePosition === undefined || own?.ingredientId === issue.ingredientId) {
        return lines ? { ...issue, context: { ...issue.context, lines } } : issue;
      }
      const linePosition = registeredIssuePosition(issue, ingredients);
      if (linePosition === undefined) return issue;
      return {
        ...issue,
        linePosition,
        ...(lines ? { context: { ...issue.context, lines } } : {}),
      };
    })
    .filter((issue) => !alreadyFound(issue));
}
