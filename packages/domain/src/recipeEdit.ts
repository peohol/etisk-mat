import { z } from "zod";
import { Id } from "./common";
import { DisplayUnit } from "./units";

/**
 * Admin-redigering av en publisert oppskrift (ADR 0132, Fase 4).
 *
 * Repo-eier ønsker en egen redigeringsflate der admin kan endre INGREDIENSER og FREMGANGSMÅTE – men
 * ALDRI overstyre skåringen: skår regnes alltid på nytt av de versjonerte formlene fra de underliggende
 * dataene (CLAUDE.md prinsipp 4/8/9). Endringene faller i to spor:
 *
 *  - ⚡ UMIDDELBART (deterministisk): mengde-/enhetsendringer, sletting av en ingrediens, og tillegg av en
 *    ingrediens som ALLEREDE finnes i korpuset/DB-en. Disse trenger ingen agent – næring/skår beregnes på
 *    nytt med eksisterende formler, og resultatet lagres i et Supabase-overstyringslag («DB vinner», på
 *    linje med substitusjoner ADR 0124 og datalån ADR 0131) som visningen union-er inn per forespørsel.
 *  - 🤖 AGENT: tillegg av en ingrediens som IKKE finnes (krever kildebelagt dataimport før bruk),
 *    utstyrsendringer, og endring av stegtekst (språkvask + re-generering av strukturerte steg). Disse
 *    sendes som en re-køet kandidat gjennom pipelinen (ADR 0052/0053).
 *
 * VIKTIG (denne slicen): dette er KUN datakontrakten + den rene KLASSIFIKATOREN som avgjør spor. Ingen
 * persistens, scoring, UI eller pipeline-kobling ennå – det kommer i senere slices (egne PR-er).
 */

/** Én konkret redigering admin gjør på en oppskrift. Diskriminert på `type`. */
export const RecipeEditChange = z
  .discriminatedUnion("type", [
    /** Endre mengde og/eller visningsenhet på en eksisterende ingredienslinje. */
    z.object({
      type: z.literal("set_quantity"),
      /** 0-basert indeks i `Recipe.ingredients`. */
      linePosition: z.number().int().nonnegative(),
      displayQuantity: z.number().positive(),
      displayUnit: DisplayUnit,
      /** Telt delenhet («fedd»/«skive»/«båt»); kun sammen med `stk` (ADR 0099). */
      countedUnit: z.string().min(1).optional(),
      note: z.string().min(1).optional(),
    }),
    /** Slett en eksisterende ingredienslinje. */
    z.object({
      type: z.literal("remove_ingredient"),
      linePosition: z.number().int().nonnegative(),
    }),
    /** Legg til en ingredienslinje (ingrediensen identifiseres med en kanonisk id). */
    z.object({
      type: z.literal("add_ingredient"),
      ingredientId: Id,
      displayQuantity: z.number().positive(),
      displayUnit: DisplayUnit,
      countedUnit: z.string().min(1).optional(),
      note: z.string().min(1).optional(),
    }),
    /**
     * Legg til en HELT NY ingrediens som IKKE finnes i korpuset ennå, identifisert med fritekst-navn.
     * Alltid agent-sporet: ingrediensen må hentes inn kildebelagt (`acquire-gaps` → kanonisering → bevis)
     * før den kan telle i skåring. Mengde/enhet er valgfrie (agenten standardiserer/parser dem).
     */
    z.object({
      type: z.literal("add_new_ingredient"),
      name: z.string().min(1),
      displayQuantity: z.number().positive().optional(),
      displayUnit: DisplayUnit.optional(),
      note: z.string().min(1).optional(),
    }),
    /** Legg til et utstyr i utstyrslista. */
    z.object({
      type: z.literal("add_equipment"),
      name: z.string().min(1),
    }),
    /** Fjern et utstyr fra utstyrslista. */
    z.object({
      type: z.literal("remove_equipment"),
      name: z.string().min(1),
    }),
    /** Skriv om hele fremgangsmåten (ett steg per element, i rekkefølge). */
    z.object({
      type: z.literal("edit_steps"),
      steps: z.array(z.string().min(1)).min(1),
    }),
  ])
  .superRefine((change, ctx) => {
    // Speil `RecipeIngredient`-invarianten (ADR 0099): `countedUnit` (telt delenhet) gir bare mening for
    // `stk`. Uten dette kunne en mengde-/tillegg-endring slippe gjennom en linje som det senere apply-/
    // override-steget (som bygger en ekte `RecipeIngredient`) ville avvist eller persistert inkonsistent.
    if (
      (change.type === "set_quantity" || change.type === "add_ingredient") &&
      change.countedUnit !== undefined &&
      change.displayUnit !== "stk"
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["countedUnit"],
        message: 'countedUnit kan bare brukes når visningsenheten er "stk" (ADR 0099).',
      });
    }
  });
export type RecipeEditChange = z.infer<typeof RecipeEditChange>;

/** Et helt redigeringssett for ÉN oppskrift (det admin har endret før «lagre»). */
export const RecipeEdit = z.object({
  recipeId: Id,
  changes: z.array(RecipeEditChange),
});
export type RecipeEdit = z.infer<typeof RecipeEdit>;

/** Hvilket spor en endring havner i: deterministisk «nå» eller agent-gjennomgang. */
export type RecipeEditTrack = "immediate" | "agent";

/**
 * Maskinlesbar grunn for sporvalget per endring (driver feedback-teksten og er testbar). De tre første
 * er umiddelbare; resten krever agent.
 */
export type RecipeEditReason =
  | "set_quantity_deterministic"
  | "remove_ingredient_deterministic"
  | "add_known_ingredient_deterministic"
  | "unit_needs_conversion_data"
  | "removed_ingredient_used_in_step"
  | "new_ingredient_needs_import"
  | "equipment_change_needs_review"
  | "step_text_needs_review";

/** Sporet en grunn impliserer. Holdes i synk med `RecipeEditReason`. */
const TRACK_BY_REASON: Record<RecipeEditReason, RecipeEditTrack> = {
  set_quantity_deterministic: "immediate",
  remove_ingredient_deterministic: "immediate",
  add_known_ingredient_deterministic: "immediate",
  unit_needs_conversion_data: "agent",
  removed_ingredient_used_in_step: "agent",
  new_ingredient_needs_import: "agent",
  equipment_change_needs_review: "agent",
  step_text_needs_review: "agent",
};

/** Kort, brukerrettet forklaring (norsk bokmål) per grunn – vises i redigeringsflaten. */
const MESSAGE_BY_REASON: Record<RecipeEditReason, string> = {
  set_quantity_deterministic: "Mengde/enhet endres – næring og skår regnes om automatisk.",
  remove_ingredient_deterministic: "Ingrediensen fjernes – næring og skår regnes om automatisk.",
  add_known_ingredient_deterministic:
    "Ingrediensen finnes i databasen – næring og skår regnes om automatisk.",
  unit_needs_conversion_data:
    "Vi mangler omregningsdata for den valgte enheten – ingrediensen må hentes/oppdateres av agentene.",
  removed_ingredient_used_in_step:
    "Ingrediensen brukes i et tilberedningssteg – stegene må ryddes av agentene.",
  new_ingredient_needs_import:
    "Ingrediensen finnes ikke i databasen ennå – den må hentes inn (kildebelagt) av agentene.",
  equipment_change_needs_review: "Utstyrsendringer gjennomgås av agentene (bl.a. språkvask).",
  step_text_needs_review:
    "Endret stegtekst gjennomgås av agentene (språkvask + nye strukturerte steg).",
};

/** Kontekst klassifikatoren trenger – injiseres av kalleren (rene predikater, ingen I/O her). */
export interface RecipeEditContext {
  /** Finnes ingrediensen som en kjent kanonisk ingrediens i korpuset/DB-en (har data)? */
  isKnownIngredient(ingredientId: string): boolean;
  /**
   * Kan den deterministiske masse-/skåringslaget håndtere visningsenheten for ingrediensen NÅ (uten ny
   * dataimport)? `true` også for tillatte men masseløse tilfeller (f.eks. `stk` uten standardvekt – det
   * gir et dekningshull, ikke en blokker, ADR 0029). `false` kun når en omregning genuint mangler og må
   * hentes (f.eks. `ml` for en ingrediens uten tetthet).
   */
  isUnitUsable(ingredientId: string, unit: DisplayUnit, countedUnit?: string): boolean;
  /** Den kanoniske ingrediens-id-en på en eksisterende linje (for `set_quantity`-oppslag). */
  lineIngredientId(linePosition: number): string | undefined;
  /** Brukes linjen i et tilberedningssteg (slik at sletting krever steg-opprydding)? */
  isLineUsedInStep(linePosition: number): boolean;
}

/** Klassifiseringen av ÉN endring. */
export interface ClassifiedEditChange {
  change: RecipeEditChange;
  track: RecipeEditTrack;
  reason: RecipeEditReason;
  /** Brukerrettet forklaring (norsk bokmål). */
  message: string;
}

/** Resultatet av å klassifisere et helt redigeringssett. */
export interface RecipeEditClassification {
  /** Hele redigeringen kan utføres umiddelbart KUN hvis ingen enkelt-endring krever agent. */
  mode: RecipeEditTrack;
  changes: ClassifiedEditChange[];
  immediateCount: number;
  agentCount: number;
}

/** Bygger ett klassifisert resultat fra en grunn (slår opp spor + melding). Ren hjelper. */
function classified(change: RecipeEditChange, reason: RecipeEditReason): ClassifiedEditChange {
  return { change, track: TRACK_BY_REASON[reason], reason, message: MESSAGE_BY_REASON[reason] };
}

/** Klassifiser én endring mot konteksten. Ren funksjon. */
function classifyChange(change: RecipeEditChange, ctx: RecipeEditContext): ClassifiedEditChange {
  switch (change.type) {
    case "set_quantity": {
      const ingredientId = ctx.lineIngredientId(change.linePosition);
      const usable =
        ingredientId !== undefined &&
        ctx.isUnitUsable(ingredientId, change.displayUnit, change.countedUnit);
      return classified(
        change,
        usable ? "set_quantity_deterministic" : "unit_needs_conversion_data",
      );
    }
    case "remove_ingredient":
      return classified(
        change,
        ctx.isLineUsedInStep(change.linePosition)
          ? "removed_ingredient_used_in_step"
          : "remove_ingredient_deterministic",
      );
    case "add_ingredient": {
      if (!ctx.isKnownIngredient(change.ingredientId)) {
        return classified(change, "new_ingredient_needs_import");
      }
      const usable = ctx.isUnitUsable(change.ingredientId, change.displayUnit, change.countedUnit);
      return classified(
        change,
        usable ? "add_known_ingredient_deterministic" : "unit_needs_conversion_data",
      );
    }
    case "add_new_ingredient":
      // Fritekst-ingrediens: finnes per definisjon ikke i korpuset ennå → må hentes inn (agent-sporet).
      return classified(change, "new_ingredient_needs_import");
    case "add_equipment":
    case "remove_equipment":
      return classified(change, "equipment_change_needs_review");
    case "edit_steps":
      return classified(change, "step_text_needs_review");
  }
}

/**
 * Avgjør DETERMINISTISK om et helt redigeringssett kan utføres umiddelbart eller krever agent-
 * gjennomgang (ADR 0132). Klassifiserer hver endring for seg; hele redigeringen er `immediate` kun hvis
 * INGEN enkelt-endring lander i agent-sporet. Ren funksjon – kalleren injiserer korpus-/enhets-oppslag.
 *
 * Et tomt redigeringssett er `immediate` (ingen endring å gjøre).
 */
export function classifyRecipeEdit(
  changes: readonly RecipeEditChange[],
  ctx: RecipeEditContext,
): RecipeEditClassification {
  const classifiedChanges = changes.map((change) => classifyChange(change, ctx));
  const agentCount = classifiedChanges.filter((c) => c.track === "agent").length;
  return {
    mode: agentCount > 0 ? "agent" : "immediate",
    changes: classifiedChanges,
    immediateCount: classifiedChanges.length - agentCount,
    agentCount,
  };
}

/** Brukerrettet feedback + bekreft-knapp for redigeringsflaten (repo-eiers ordlyd, ADR 0132). */
export interface RecipeEditFeedback {
  feedback: string;
  buttonLabel: string;
}

/** Den eksakte feedback-teksten og knappe-etiketten flaten skal vise for et klassifisert sett. Ren. */
export function recipeEditFeedback(classification: RecipeEditClassification): RecipeEditFeedback {
  return classification.mode === "agent"
    ? { feedback: "Endringene krever agentgjennomgang.", buttonLabel: "Overlat til agentene nå" }
    : { feedback: "Endringene kan utføres umiddelbart.", buttonLabel: "Oppdater oppskriften nå" };
}
