import type { DisplayUnit, RecipeStep } from "@etisk-mat/domain";
import type { ServingsInfo } from "@/lib/format-servings";

/*
 * Delte typer for admin-verktøyene på oppskriftssiden (ADR 0152). Serialiserbare visningsdata bygget
 * server-side (kun for admin) og sendt inn i klientkomponentene.
 */

/**
 * Hva redigeringsflaten redigerer (ADR 0160): en PUBLISERT oppskrift (som før), eller en KANDIDAT
 * under vurdering i pipeline-køen. Kandidater lagres på samme overlegg-mekanisme (`recipe_overrides`,
 * lest ved visning både før og etter publisering), men uten funksjonene som forutsetter en publisert
 * DB-oppskrift: byttealternativer, skjul/vis/slett og «ny ingrediens»-agentsporet.
 */
export type RecipeAdminTarget = { kind: "published" } | { kind: "candidate"; candidateId: string };

/** En kjent ingrediens admin kan velge (legge til / bytte til), med enhetene som kan brukes. */
export interface AdminCorpusItem {
  id: string;
  name: string;
  units: DisplayUnit[];
}

/** Én ingredienslinje i oppskriften, slik redigeringsflaten trenger den. */
export interface AdminLineView {
  position: number;
  ingredientId: string;
  name: string;
  displayQuantity?: number;
  displayUnit?: DisplayUnit;
  /** Delenhet («fedd»/«skive») – linjen låses til delenheten ved mengderedigering. */
  countedUnit?: string;
  /** Uspesifisert mengde (ADR 0054): kun navn/notat, mengden kan ikke redigeres her. */
  unspecified: boolean;
  note?: string;
  /** Seksjonsoverskrift i ingredienslisten (vises, redigeres ikke). */
  section?: string;
  /** Enhetene som kan velges for linjen (kun de som kan regnes om til masse). */
  units: DisplayUnit[];
}

/** Ett lagret byttealternativ-sett for en ingredienslinje. */
export interface AdminSubstitutionView {
  id: string;
  position: number;
  alternatives: { ingredientId: string; name: string; ratio?: number; note?: string }[];
  rationale?: string;
}

/** Alt redigeringsflaten trenger, bygget server-side kun når betrakteren er admin. */
export interface RecipeAdminData extends ServingsInfo {
  /** Hva som redigeres: publisert oppskrift (default) eller pipeline-kandidat (ADR 0160). */
  target: RecipeAdminTarget;
  recipeId: string;
  slug: string;
  title: string;
  description: string;
  totalTimeMinutes: number | null;
  lines: AdminLineView[];
  /** Hele det gjeldende stegsettet (inkl. «finn fram»-stegene, som bevares urørt). */
  steps: RecipeStep[];
  equipment: string[];
  /** Søkbart korpus for «legg til ingrediens» og byttealternativer. */
  corpus: AdminCorpusItem[];
  substitutions: AdminSubstitutionView[];
  visibility: "visible" | "hidden" | "deleted";
  /** Når oppskriften ble skjult. Sendes med når den vises igjen, så en nyere skjuling blir stående. */
  hiddenAt?: string;
  /** Forklaring når oppskriften er skjult (f.eks. automatisk skjult i påvente av ingrediensimport). */
  hiddenNote?: string;
  /** Kan den siste lagrede endringen angres trygt? */
  canUndo: boolean;
  /**
   * Fingeravtrykk av utgangspunktet editoren ble bygget fra (issue #601). Sendes med ved lagring, så
   * serveren kan avvise redigeringen hvis oppskriften er endret i mellomtiden.
   */
  baseFingerprint: string;
}
