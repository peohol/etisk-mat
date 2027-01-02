import { z } from "zod";
import { IsoDateTime } from "./common";
import { AgentTaskKind } from "./agentTask";
import { IngredientCategory } from "./ingredient";
import { IngredientGapDimension } from "./ingredientGap";

/**
 * Avklaringskøen, del 2 (ADR 0177 pkt. 4, ADR 0182). Et spørsmål som krever repo-eiers faglige eller
 * normative vurdering registreres med problemstilling, hva som er prøvd, anbefaling og 2–4 svarvalg.
 * Når det er avgjort, blir svaret en gjenbrukbar REGEL med et avgrenset virkeområde (hvilke ingredienser,
 * kategorier, dimensjoner eller oppgavetyper den gjelder for). Agentene får reglene som gjelder, med i
 * oppgaver og ingrediensoppslag, så samme spørsmål ikke stilles på nytt.
 *
 * Speiler tabellen `agent_clarifications` (migrasjon `20261209900000_agent_clarifications.sql`).
 */

/**
 * - `open`: venter på repo-eier.
 * - `decided`: avgjort; svaret er en gjeldende regel.
 * - `withdrawn`: trukket før avgjørelse (f.eks. løst på annen måte).
 * - `retired`: en avgjort regel som ikke gjelder lenger.
 */
export const ClarificationStatus = z.enum(["open", "decided", "withdrawn", "retired"]);
export type ClarificationStatus = z.infer<typeof ClarificationStatus>;

/** Ingrediens-id eller slug. Begge godtas, fordi oppgaver kan bruke korpus-id og databasen UUID. */
const IngredientRef = z.string().trim().min(1).max(200);

/**
 * Virkeområdet: hvert felt som er satt, MÅ treffe (OG mellom feltene, ELLER innen et felt). Minst ett felt
 * må være satt, så en regel aldri gjelder alt (unngår overgeneralisering).
 */
export const ClarificationScope = z
  .object({
    ingredients: z.array(IngredientRef).min(1).max(50).optional(),
    categories: z.array(IngredientCategory).min(1).max(20).optional(),
    dimensions: z.array(IngredientGapDimension).min(1).optional(),
    taskKinds: z.array(AgentTaskKind).min(1).optional(),
  })
  .strict()
  .refine(
    (scope) => Object.values(scope).some((value) => Array.isArray(value) && value.length > 0),
    {
      message:
        "Virkeområdet må avgrenses: oppgi minst én ingrediens, kategori, dimensjon eller oppgavetype.",
    },
  );
export type ClarificationScope = z.infer<typeof ClarificationScope>;

/**
 * Handlinger et svarvalg eksplisitt gir agentene lov til når det velges (ADR 0184). Koden leser aldri
 * svarteksten for å avgjøre hva en regel tillater; bare denne listen på det valgte svaret teller.
 * - `accept_unspecified`: godta en linje uten mengde (oppskriftsproblem).
 * - `fill_environment_hole`: fylle et dokumentert ærlig miljøhull (ADR 0074) med en stedfortreder-
 *   kategori, slik redaksjonen har bestemt (f.eks. ferske urter som «andre grønnsaker»).
 * - `frying_oil_uptake`: koden regner ut olje til frityr fra et kildebelagt oljeopptak (pkt. 11).
 * - `foreign_dairy_proxy`: importert meieri av kumelk (f.eks. parmesan) kan få vurderingen for norsk
 *   melkeku som tydelig merket stedfortreder (ADR 0190 pkt. 7).
 * - `drained_fraction`: en vare i lake uten oppgitt avrent vekt prises med standardens kildebelagte
 *   andel avrent vekt, regnet ut av koden og merket i begrunnelsen (ADR 0191).
 * - `counted_spice_without_weight`: et helt krydder oppgitt i stykk uten kjent vekt per stykk
 *   (laurbærblad) trenger ikke gramvekt for å være publiseringsklart (ADR 0190 pkt. 8).
 * - `allow_not_applicable`: hullet kan merkes «ikke aktuelt» selv om det i prinsippet kan fylles, når
 *   regelens vilkår er oppfylt (f.eks. smakstilsetning i teskjemengder uten Matvaretabellen-rad).
 *   Kontrolløren vurderer vilkåret (ADR 0190 pkt. 9).
 * - `package_weight`: «1 pakke» uten vekt i kilden får vekten av en vanlig norsk pakke, hentet av koden
 *   fra butikkvaren prisen er regnet ut fra, og merket i notatet (ADR 0184 pkt. 12).
 * - `whole_item_weight`: det samme for «1 bunt», «1 brød» og andre hele salgsenheter, der agenten kan
 *   peke på en butikkvare av typen kilden beskriver når prisvaren er en annen type (ADR 0184 pkt. 14).
 * - `borrow_weight`: en ingrediens uten vekt per volum eller stykk i en godkjent kilde kan låne den fra en
 *   lignende matvare i Matvaretabellen. Bare vekten lånes, merket som stedfortreder (ADR 0184 pkt. 15).
 * - `cooking_fat_estimate`: smør og olje til steking i panne eller på brød uten oppgitt mengde regnes ut
 *   av koden fra Matvaretabellen, og merkes som anslag (ADR 0184 pkt. 13).
 * - `bread_oil_estimate`: det samme for olje som helles over brød (ADR 0184 pkt. 16).
 * - `dish_oil_estimate`: olje som dryppes over en salat eller en annen ferdig rett uten oppgitt mengde,
 *   regnes av koden som en fast mengde per porsjon, og merkes som anslag (ADR 0184 pkt. 17).
 * - `oven_fat_estimate`: smør og olje som smøres på eller blandes med mat som stekes i ovnen, regnes ut av
 *   koden med samme tall som for stekepanne, og merkes som anslag (ADR 0184 pkt. 18).
 * - `coating_adherence`: av mel og strø maten vendes i, regnes bare det som fester seg, med andeler fra
 *   Matvaretabellen (#869).
 * - `chicken_fillet_weight`: en hel kyllingfilet uten oppgitt vekt veier det Matvaretabellen oppgir som én
 *   porsjon, hentet av koden og merket som anslag (ADR 0184 pkt. 19).
 * - `side_salad_portion`: salat som tilbehør uten mengde får Helsedirektoratets porsjon per person, regnet ut
 *   av koden og merket som anslag (ADR 0184 pkt. 19).
 * - `side_vegetable_portion`: kokebanan og svarte bønner ved siden av en rett uten mengde får 50 g per person,
 *   regnet ut av koden og merket som anslag (ADR 0184 pkt. 20).
 * - `herb_leaves_without_weight`: urter oppgitt i blader vises med antallet og trenger ikke vekt for å være
 *   publiseringsklare. De regnes ikke med i skårene (ADR 0184 pkt. 19).
 */
export const ClarificationGrant = z.enum([
  "accept_unspecified",
  "fill_environment_hole",
  "assume_water_density",
  "standard_portion",
  "relative_quantity",
  "frying_oil_uptake",
  "foreign_dairy_proxy",
  "drained_fraction",
  "counted_spice_without_weight",
  "allow_not_applicable",
  "package_weight",
  "whole_item_weight",
  "borrow_weight",
  "cooking_fat_estimate",
  "bread_oil_estimate",
  "dish_oil_estimate",
  "oven_fat_estimate",
  "coating_adherence",
  "chicken_fillet_weight",
  "side_salad_portion",
  "side_vegetable_portion",
  "herb_leaves_without_weight",
]);
export type ClarificationGrant = z.infer<typeof ClarificationGrant>;

/** Ett svarvalg: kort navn og hva som skjer (regelen agentene følger) hvis det velges. */
export const ClarificationOption = z
  .object({
    label: z.string().trim().min(1).max(80),
    consequence: z.string().trim().min(5).max(500),
    /** Handlinger valget gir lov til når det velges (ADR 0184). Fritekstsvar gir ingen. */
    grants: z.array(ClarificationGrant).min(1).max(5).optional(),
  })
  .strict();
export type ClarificationOption = z.infer<typeof ClarificationOption>;

export const ClarificationOptions = z.array(ClarificationOption).min(2).max(4);

export const Clarification = z.object({
  id: z.guid(),
  status: ClarificationStatus,
  /** Kort overskrift i hverdagsspråk («Hvilken tetthet skal vaniljeekstrakt ha?»). */
  title: z.string().min(5).max(200),
  /** Problemstillingen, forklart for en ikke-tekniker. */
  question: z.string().min(10).max(2000),
  /** Hva agentene har prøvd, og hvilke kilder som finnes. */
  background: z.string().max(4000),
  /** Anbefalingen med begrunnelse. */
  recommendation: z.string().max(2000),
  options: ClarificationOptions,
  recommendedOption: z.number().int().min(0).max(3).nullable(),
  scope: ClarificationScope,
  /** Blokkerte oppgaver som venter på svaret og settes i gang igjen når det kommer. */
  taskIds: z.array(z.guid()),
  raisedBy: z.string().min(1),
  raisedAt: IsoDateTime,
  /** Regelen slik den gjelder etter avgjørelsen (valgt svar + eventuell merknad). */
  answer: z.string().min(1).nullable(),
  chosenOption: z.number().int().min(0).max(3).nullable(),
  decidedBy: z.string().min(1).nullable(),
  decidedAt: IsoDateTime.nullable(),
  closedNote: z.string().nullable(),
  closedAt: IsoDateTime.nullable(),
  updatedAt: IsoDateTime,
});
export type Clarification = z.infer<typeof Clarification>;

/**
 * Handlingene en avgjort regel gir lov til: `grants` på det valgte svaret. Et fritekstsvar (ingen valgt
 * svar) eller en regel som ikke er avgjort, gir ingen. Ren funksjon.
 */
export function clarificationGrants(
  rule: Pick<Clarification, "status" | "options" | "chosenOption">,
): ClarificationGrant[] {
  if (rule.status !== "decided" || rule.chosenOption === null) return [];
  return rule.options[rule.chosenOption]?.grants ?? [];
}

/** Det en regel sammenlignes mot: en oppgave eller en ingrediens. Ukjente felt treffer ikke et satt filter. */
export interface ClarificationTarget {
  /** Id og/eller slug for ingrediensen (korpus-id, UUID eller slug). */
  ingredientKeys?: readonly string[];
  category?: string | null;
  dimension?: string | null;
  taskKind?: string | null;
  /** For en kontrolloppgave: hva slags arbeid den kontrollerer. */
  reviewedTaskKind?: string | null;
}

function fieldMatches(allowed: readonly string[] | undefined, values: readonly string[]): boolean {
  if (!allowed || allowed.length === 0) return true;
  return values.some((value) => allowed.includes(value));
}

/**
 * Gjelder regelen oppgavetypen? En kontroll følger arbeidet den kontrollerer: kontrolløren ser de samme
 * reglene som agenten som gjorde jobben, og ikke regler for andre oppgavetyper. En regel som bare er
 * avgrenset til `quality_check`, gjelder alle kontroller.
 */
function taskKindMatches(
  allowed: readonly string[] | undefined,
  target: Pick<ClarificationTarget, "taskKind" | "reviewedTaskKind">,
): boolean {
  if (!allowed || target.taskKind === undefined) return true;
  const { taskKind, reviewedTaskKind } = target;
  const worked = allowed.filter((kind) => kind !== "quality_check");
  if (taskKind === "quality_check" && reviewedTaskKind && worked.length > 0) {
    return worked.includes(reviewedTaskKind);
  }
  return fieldMatches(allowed, taskKind ? [taskKind] : []);
}

/**
 * Gjelder regelens virkeområde for målet? Et felt som ikke er satt i virkeområdet, avgrenser ikke. Et felt
 * som ER satt, krever at målet har en verdi som treffer. `dimensions` er unntaket for ingrediensoppslag uten
 * dimensjon (`dimension` ikke oppgitt): da vises regelen, fordi den gjelder en av ingrediensens dimensjoner.
 */
export function clarificationScopeMatches(
  scope: ClarificationScope,
  target: ClarificationTarget,
): boolean {
  const optional = (value: string | null | undefined) => (value ? [value] : []);
  return (
    fieldMatches(scope.ingredients, target.ingredientKeys ?? []) &&
    fieldMatches(scope.categories, optional(target.category)) &&
    (target.dimension === undefined ||
      fieldMatches(scope.dimensions, optional(target.dimension))) &&
    taskKindMatches(scope.taskKinds, target)
  );
}

/**
 * Er `next` like smalt som eller smalere enn `original`? Hvert felt som var satt, må fortsatt være satt og
 * være en delmengde; nye felt kan legges til, siden de bare avgrenser mer. Brukes når virkeområdet
 * justeres ved avgjørelsen, så regelen aldri blir bredere enn spørsmålet repo-eier så.
 */
export function isScopeNarrowerOrEqual(
  original: ClarificationScope,
  next: ClarificationScope,
): boolean {
  const fields = ["ingredients", "categories", "dimensions", "taskKinds"] as const;
  return fields.every((field) => {
    const before = original[field] as readonly string[] | undefined;
    if (!before) return true;
    const after = next[field] as readonly string[] | undefined;
    return !!after && after.every((value) => before.includes(value));
  });
}

/** Gjeldende regler (avgjorte spørsmål) som treffer målet. */
export function applicableClarificationRules(
  clarifications: readonly Clarification[],
  target: ClarificationTarget,
): Clarification[] {
  return clarifications.filter(
    (item) => item.status === "decided" && clarificationScopeMatches(item.scope, target),
  );
}

/**
 * Avgjorte regler som gjelder målet OG eksplisitt gir lov til handlingen (`grants` på valgt svar,
 * ADR 0184). Det er dette – aldri svarteksten – som gjør en ellers sperret handling lov. Ren funksjon.
 */
export function rulesGranting(
  clarifications: readonly Clarification[],
  grant: ClarificationGrant,
  target: ClarificationTarget,
): Clarification[] {
  return applicableClarificationRules(clarifications, target).filter((rule) =>
    clarificationGrants(rule).includes(grant),
  );
}

/** Lengste regeltekst databasen tar imot. */
export const CLARIFICATION_ANSWER_MAX = 2000;
/**
 * Lengste merknad ved svar. Valgt svar (navn ≤ 80 + konsekvens ≤ 500) + «Merknad: » + merknaden holder seg
 * da alltid under `CLARIFICATION_ANSWER_MAX`, så et gyldig svar aldri avvises av databasen.
 */
export const CLARIFICATION_COMMENT_MAX = 1400;

/** Teksten regelen lagres med når et svarvalg velges, med eventuell merknad fra den som avgjør. */
export function clarificationAnswerText(
  options: readonly ClarificationOption[],
  chosenOption: number | null,
  comment: string | null | undefined,
): string {
  const chosen = chosenOption === null ? undefined : options[chosenOption];
  const note = comment?.trim() ?? "";
  const parts = [
    chosen ? `${chosen.label}: ${chosen.consequence}` : "",
    note ? (chosen ? `Merknad: ${note}` : note) : "",
  ].filter(Boolean);
  return parts.join(" ");
}
