import type {
  AgentQueueRejection,
  AgentRole,
  AgentTask,
  AgentTaskKind,
  AgentTaskReleaseReason,
  AgentTaskStatus,
  AgentTaskSubjectType,
  EvidenceItem,
  Ingredient,
  IngredientGapDimension,
  IngredientIdentity,
  IngredientWelfareSource,
  NutritionMatch,
  Recipe,
  RecipeOverride,
} from "@etisk-mat/domain";
import type { BorrowedWeightPort } from "./borrowedWeight";
import type { ImagePort } from "./images";
import type { PricePort } from "./priceActions";
import type { NotApplicablePort } from "./notApplicable";
import type { NewIngredientPort } from "./newIngredients";
import type { IngredientNamePort } from "./ingredientNames";
import type { ClarificationPort } from "./clarification";
import type { RecipeDecisionPort } from "./recipeDecisions";
import type { PipelineRunPort } from "./recipeFlow";
import type { RecipeImportPort } from "./recipeImports";
import type { RecipeIssuePort } from "./recipeIssues";
import type { RecipeMenuFactsPort } from "./recipeMenuFacts";

/**
 * Portene handlingene bruker (ADR 0177). Kjernen kjenner ikke Supabase eller HTTP; adapterne
 * (`supabase.ts`) og testene (falske porter) leverer implementasjonene. Slik kan samme handlingsliste
 * eksponeres over HTTP/CLI nå og MCP senere uten ny logikk.
 */

/** Den autentiserte kalleren. Rollen kommer fra nøkkelen, aldri fra forespørselen. */
export interface Caller {
  keyId: string;
  role: AgentRole;
  label: string;
}

export type QueueOutcome<T> = { ok: true; value: T } | { ok: false; code: AgentQueueRejection };

export interface ClaimOutcome {
  claimed: boolean;
  task?: AgentTask;
}

export interface CompleteOutcome {
  alreadyRecorded: boolean;
  task: AgentTask;
}

export interface EnqueueInput {
  kind: AgentTaskKind;
  subjectType: AgentTaskSubjectType;
  subjectId: string;
  subjectDetail: string;
  payload: Record<string, unknown>;
  priority: number;
  createdBy: string;
  /**
   * Opprett oppgaven direkte som blokkert (venter på avklaring) i stedet for ledig. Finnes en ledig
   * oppgave på samme gjenstand, blokkeres den; en reservert eller blokkert oppgave røres ikke.
   */
  blocked?: { reason: string; note: string };
}

export interface QueuePort {
  counts(): Promise<Array<{ kind: AgentTaskKind; status: AgentTaskStatus; count: number }>>;
  list(filter: {
    statuses: AgentTaskStatus[];
    kinds?: AgentTaskKind[];
    /** Bare oppgaver med en av disse `subjectDetail`-verdiene (filtreres i databasen). */
    subjectDetails?: string[];
    limit: number;
    /** Hopp over så mange (for å lese side for side; rekkefølgen er stabil). */
    offset?: number;
  }): Promise<AgentTask[]>;
  get(taskId: string): Promise<AgentTask | null>;
  enqueue(input: EnqueueInput): Promise<{ created: boolean; task: AgentTask }>;
  claim(
    keyId: string,
    kinds: AgentTaskKind[] | null,
    leaseSeconds: number,
    /** Bare oppgaver med en av disse `subjectDetail`-verdiene (f.eks. «price»). */
    subjectDetails?: string[],
  ): Promise<QueueOutcome<ClaimOutcome>>;
  heartbeat(
    keyId: string,
    taskId: string,
    claimToken: string,
    leaseSeconds: number,
  ): Promise<QueueOutcome<AgentTask>>;
  release(
    keyId: string,
    taskId: string,
    claimToken: string,
    reason: AgentTaskReleaseReason,
    note: string | null,
  ): Promise<QueueOutcome<AgentTask>>;
  complete(
    keyId: string,
    taskId: string,
    claimToken: string,
    result: Record<string, unknown>,
  ): Promise<QueueOutcome<CompleteOutcome>>;
  /**
   * Svar på en blokkert oppgave (kun koordinator, håndheves i databasen): svaret legges i
   * `payload.clarifications`, forsøkene nullstilles og oppgaven blir ledig igjen.
   */
  answerBlocked(keyId: string, taskId: string, answer: string): Promise<QueueOutcome<AgentTask>>;
  /** Avbryter de aktive oppgavene for én gjenstand (de slettes ikke). Returnerer hvor mange. */
  cancelSubject(input: {
    kind: AgentTaskKind;
    subjectType: AgentTask["subjectType"];
    subjectId: string;
    subjectDetail: string;
    reason: string;
  }): Promise<number>;
}

export interface ContentPort {
  /** Oppskriftene slik databasen har dem, uten redaktørendringene. */
  listRecipes(): Promise<Recipe[]>;
  /** Redaktørendringene nettstedet legger oppå oppskriftene (ADR 0132/0152). Kaster når de ikke kan leses. */
  listRecipeOverrides(): Promise<RecipeOverride[]>;
  /**
   * Ingrediensene i databasen (`id` = databasens UUID), med redaktørens navn og kategori og uten slettede.
   * Id-en agentene skal se, gir `ingredientIdFor` (`ingredientLookup.ts`).
   */
  listIngredients(): Promise<Ingredient[]>;
  /** Alle aliaser (ett kall, brukes av søk og ingrediensoppslag). */
  listAliases(): Promise<Array<{ ingredientId: string; alias: string }>>;
  /** Alle bevis der `subjectId` er ingrediensen/oppskriften. */
  listEvidenceForSubject(subjectId: string): Promise<EvidenceItem[]>;
}

export interface AuditPort {
  /** Slår opp en aktiv nøkkel, eller nøkkelen et gyldig tilgangstoken hører til, på SHA-256-hash. */
  findCallerByKeyHash(keyHash: string): Promise<Caller | null>;
  /** Append-only hendelse. Skal aldri inneholde nøkler eller kildetekst. */
  logEvent(event: {
    keyId: string | null;
    taskId: string | null;
    action: string;
    outcome: "ok" | "rejected" | "error";
    detail: Record<string, unknown>;
  }): Promise<void>;
}

/** Ett åpent hull: en ingrediens mangler data for én dimensjon (samme signal som ingredienssiden). */
export interface OpenGap {
  ingredientId: string;
  slug: string;
  name: string;
  category: string;
  dimension: IngredientGapDimension;
  /**
   * Satt når koden vet at agenter IKKE kan fylle hullet forsvarlig (f.eks. et dokumentert ærlig miljøhull
   * etter ADR 0074, eller et utenlandsk meieriprodukt for dyrevelferd). Hullet vises da med
   * `agentCanFill: false` og denne forklaringen, og legges aldri i køen. Et menneske kan fortsatt avgjøre det.
   */
  agentBlockedReason?: string | null;
  /**
   * En avgjort regel (`grants: ["allow_not_applicable"]`) lar hullet merkes «ikke aktuelt» selv om det i
   * prinsippet kan fylles. Kontrolløren vurderer om regelens vilkår er oppfylt.
   */
  notApplicableAllowed?: boolean;
  /**
   * Oppskriftene som bruker mer av sausen eller smakstilsetningen enn en godkjent «ikke aktuelt» for næring dekker
   * (1 ss, #938). Hullet må da fylles, selv om merkingen er godkjent.
   */
  openInRecipes?: string[];
}

export type GapFillRejection =
  | "not_found"
  | "already_covered"
  | "not_fillable"
  | "ineligible"
  | "invalid_lookup"
  | "invalid_input"
  | "unavailable"
  | "changed_since_fill"
  | "error";

export type GapFillOutcome =
  | { ok: true; stored: number; summary: string }
  | { ok: false; code: GapFillRejection; message: string };

/**
 * «Fyll hull» (ADR 0177, adminavvikling trinn A). Agenten velger bare oppslaget (P&N-produktkategori
 * eller kildedyr); tallene bygges deterministisk av koden fra versjonerte kildesnapshots (prinsipp 9).
 * Implementeres i web-appen, der dekningsberegningen bor.
 */
/** Én næringsverdi slik skåringen bruker den (per 100 g). */
export interface NutritionValue {
  claim: string;
  value: number;
  unit: string;
  basis: string;
}

/**
 * Næringstallene ingrediensen faktisk har nå, og hvor de kommer fra. Lar kontrolløren se tallene en
 * næringsfylling lagret, ikke bare hvilken matvare som ble valgt.
 */
export interface IngredientCurrentNutrition {
  /** «korpus» = egen Matvaretabellen-rad i repoet, «matvaretabellen_rad» og «usda_rad» = versjonert rad i
   *  databasen (ADR 0185, #941), «lån» = datalån fra en annen ingrediens (ADR 0130/0131). */
  origin: "korpus" | "matvaretabellen_rad" | "usda_rad" | "lån";
  /** Kort beskrivelse av kilden, f.eks. matvarenavn og -kode eller utlånerens navn. */
  source: string;
  foodId: string | null;
  lenderId: string | null;
  /**
   * Samme matvare eller en stedfortreder med lavere sikkerhet (#683). Null for korpusets egne tall.
   */
  match: NutritionMatch | null;
  /** Sikkerheten tallene er lagret med (den laveste av dem). */
  confidence: number;
  values: NutritionValue[];
}

/** Tallene kunne ikke leses nå (databasen svarte ikke). Ikke det samme som at de mangler. */
export interface DataUnavailable {
  unavailable: true;
  message: string;
}
export type NutritionUnavailable = DataUnavailable;

/** Bevisene klima- og dyrevelferdsskåren faktisk bygger på for ingrediensen. Tom liste = ingen tall. */
export interface IngredientCurrentImpact {
  environment: EvidenceItem[];
  welfare: EvidenceItem[];
  /** Kildedyret velferdstallene følger, med begrunnelsen (og eventuelt stedfortrederforbehold). */
  welfareSource?: Pick<IngredientWelfareSource, "sourceAnimal" | "rationale">;
}

/** En vekt utregningen bruker for ingrediensen, og hvor den kommer fra (#700). */
export interface IngredientMassFact {
  value: number;
  /** Tittelen på kilden, eller null når verdien ikke kan spores til en kilde. */
  source: string | null;
  /** Hvordan tallet er lest av kilden, f.eks. matvare og porsjonsmål. */
  basis: string | null;
  /** Tallet er lest av en lignende matvare. */
  standIn: boolean;
  confidence: number | null;
}

/** Vektene som gjør ts, ss, dl og stk om til gram. Null = ingrediensen har ingen slik vekt. */
export interface IngredientCurrentMass {
  densityGramPerMl: IngredientMassFact | null;
  gramPerPiece: IngredientMassFact | null;
  /** Vekten av én skive (#922). */
  gramPerSlice: IngredientMassFact | null;
}

/** Tabellen `nutrition_candidates` søker i. */
export type NutritionSearchSource = "matvaretabellen" | "usda";

export interface GapPort {
  listOpenGaps(): Promise<OpenGap[]>;
  /**
   * Gjeldende næringstall for ingrediensen (id eller slug), null når den ikke har næring, eller
   * `{ unavailable: true }` når tallene ikke kunne leses.
   */
  currentNutrition?(ingredient: {
    id: string;
    slug: string;
  }): Promise<IngredientCurrentNutrition | NutritionUnavailable | null>;
  /**
   * Gjeldende klima- og dyrevelferdstall (id eller slug), også de som er fylt gjennom køen, eller
   * `{ unavailable: true }` når de ikke kunne leses.
   */
  currentImpact?(ingredient: {
    id: string;
    slug: string;
  }): Promise<IngredientCurrentImpact | DataUnavailable>;
  /**
   * Vektene oppskriftene regner med for ingrediensen, også fra lagrede rader og datalån, eller
   * `{ unavailable: true }` når de ikke kunne leses.
   */
  currentMass?(ingredient: Ingredient): Promise<IngredientCurrentMass | DataUnavailable>;
  fillGap(input: {
    ingredientId: string;
    dimension: IngredientGapDimension;
    lookupKey: string;
    rationale: string;
    /** Navnet på nøkkelen som fyller (sporbarhet i lagringen der den støttes). */
    filledBy?: string;
    /** Bare næring: er matvaren samme matvare som ingrediensen, eller en stedfortreder? */
    nutritionMatch?: NutritionMatch;
    /** Bare pris: søkeordet som førte til varen. */
    searchTerm?: string;
  }): Promise<GapFillOutcome>;
  /**
   * Fjerner en agentfylling (kontrolløren underkjente den) via samme vei som admin bruker – men BARE når
   * det som er lagret fortsatt er nøyaktig den fyllingen (samme oppslag og begrunnelse). Er det endret
   * eller lagt inn av andre, svarer den `changed_since_fill` og sletter ingenting. Er ingenting lagret
   * (allerede fjernet, f.eks. av redaktøren), regnes fjerningen som gjort.
   */
  revertFill(input: {
    ingredientId: string;
    dimension: IngredientGapDimension;
    lookupKey: string;
    rationale: string;
  }): Promise<{ ok: true } | { ok: false; code: GapFillRejection; message: string }>;
  /**
   * Matvarer som passer et søkeord, rangert: i Matvaretabellens live katalog (ADR 0185), eller i USDA-tabellen
   * når Matvaretabellen mangler matvaren (#941). `lenderId` er satt når matvaren allerede finnes i korpuset; da
   * lånes næringen i stedet for å hente den på nytt.
   */
  nutritionCandidates?(
    query: string,
    source: NutritionSearchSource,
  ): Promise<
    | {
        ok: true;
        candidates: Array<{
          foodId: string;
          foodName: string;
          /** Varegruppen hos USDA. */
          group?: string;
          lenderId?: string | null;
          /** Hovedtallene per 100 g, med samme enhetsnavn som næringsbevisene. Null = ikke oppgitt. */
          nutrientsPer100g: Record<string, number | null>;
          /** Kildens mål med vekt («1 dl = 55 g»). */
          portions?: string[];
          /** Hvor mange prosent av varen som spises. Null = ikke oppgitt. */
          ediblePercent?: number | null;
        }>;
      }
    | { ok: false; code: "unavailable"; message: string }
  >;
}

export interface AgentApiPorts {
  queue: QueuePort;
  content: ContentPort;
  audit: AuditPort;
  /** Den ene ingrediens-id-en (#608). Uten den kjennes bare korpusets id-er igjen (`ingredientLookup.ts`). */
  ingredientIdentity?: IngredientIdentity;
  /** Valgfri: bare der dekningsberegningen finnes (web-appen). Uten den svarer hull-handlingene «unavailable». */
  gaps?: GapPort;
  /** Valgfri: prisoppslag i Kassalapp og nye prisversjoner (`priceActions.ts`), bare i web-appen. */
  prices?: PricePort;
  /** Valgfri: lånt vekt fra en lignende matvare (`borrowedWeight.ts`), bare i web-appen. */
  borrowedWeights?: BorrowedWeightPort;
  /** Valgfri: «ikke aktuelt»-merkinger for hull (ADR 0178). Uten den finnes ingen merkinger. */
  notApplicable?: NotApplicablePort;
  /** Valgfri: beslutninger og aliaser for nye ingrediensutkast (ADR 0180, `newIngredients.ts`). */
  newIngredients?: NewIngredientPort;
  /** Valgfri: søkeord ingrediensene har i butikkene (`ingredientNames.ts`). */
  ingredientNames?: IngredientNamePort;
  /** Valgfri: spørsmål til repo-eier og gjeldende regler (ADR 0182, `clarification.ts`). */
  clarifications?: ClarificationPort;
  /** Valgfri: problemer i oppskrifter som venter på vurdering (ADR 0181, `recipeIssues.ts`), bare i web-appen. */
  recipeIssues?: RecipeIssuePort;
  /** Valgfri: tid, vanskelighet, hovedråvare, kjøkken og rester til menyplanleggingen (`recipeMenuFacts.ts`). */
  recipeMenuFacts?: RecipeMenuFactsPort;
  /** Valgfri: agentkontroll av oppskrifter som venter på vurdering (ADR 0187, `recipeDecisions.ts`). */
  recipeDecisions?: RecipeDecisionPort;
  /** Valgfri: nye oppskrifter fra admin og oppfølgingen av dem (ADR 0188, `recipeImports.ts`). */
  recipeImports?: RecipeImportPort;
  /** Valgfri: kjøringene av fil-pipelinen, for oppskriftsflyten (`recipeFlow.ts`). */
  pipelineRuns?: PipelineRunPort;
  /** Valgfri: bildeforslag fra ChatGPT (`images.ts`), bare i web-appen. */
  images?: ImagePort;
}
