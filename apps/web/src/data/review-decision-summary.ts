import {
  COATING_ROLE_LABELS_NB,
  CoatingAssignment,
  COOKING_WATER_LABELS_NB,
  DecidedCookingWater,
  PortionDecision,
  type ReviewIssue,
  type ReviewResolutionAction,
} from "@etisk-mat/domain";
import { upperFirst } from "@/lib/text";
import { portionCount, servingsLabel } from "@/lib/format-servings";

/**
 * Klartekst-oppsummering av en lagret løsning på et problem i en oppskrift, for innsyn på
 * vurderingssiden. Rene funksjoner uten I/O – navneoppslag injiseres.
 */

/** Beslutningens inndata slik kortet trenger dem (delmengde av `ReviewResolution`/audit-snapshot). */
export interface DecisionInputView {
  action: ReviewResolutionAction;
  freeText?: string;
  structuredPayload?: Record<string, unknown>;
  notes?: string;
}

/** Kort etikett per handling. Dagligdags norsk. */
export const DECISION_ACTION_LABEL: Record<ReviewResolutionAction, string> = {
  set_quantity: "Mengde satt",
  accept_unspecified: "Godtatt uten mengde",
  set_servings: "Antall porsjoner anslått",
  set_portions: "Porsjonen vurdert",
  remove: "Fjernet",
  dismiss: "Avvist – ikke et problem",
  requeue: "Sendes til ny gjennomkjøring",
  choose_match: "Ingrediens valgt",
  enter_data: "Tall lagt inn",
  borrow_data: "Næring lånes",
  incorporate_subrecipe: "Underoppskrift sendt inn",
  link_subrecipe: "Koblet til underoppskrift",
  edit_steps: "Fremgangsmåte rettet",
  add_ingredient: "Ingrediens lagt til",
  correct_from_source: "Rettet etter kilden",
  set_edible_weight: "Vekt uten bein, skall og væske avgjort",
  set_coating: "Panering avgjort",
};

function payloadString(
  payload: Record<string, unknown> | undefined,
  key: string,
): string | undefined {
  const value = payload?.[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function payloadNumber(
  payload: Record<string, unknown> | undefined,
  key: string,
): number | undefined {
  const value = payload?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function payloadList(payload: Record<string, unknown> | undefined, key: string): string[] {
  const value = payload?.[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

/**
 * Hva som ble lagt inn for et løst problem – konkrete verdier fra beslutningen, i klartekst.
 * `nameOf` slår opp ingrediensnavn for id-er (faller tilbake til id-en).
 */
export function describeDecisionInput(
  input: DecisionInputView,
  nameOf: (ingredientId: string) => string = (id) => id,
): string[] {
  const payload = input.structuredPayload;
  const lines: string[] = [];
  switch (input.action) {
    case "set_quantity": {
      const quantity = payloadNumber(payload, "displayQuantity");
      const unit = payloadString(payload, "displayUnit");
      if (quantity !== undefined && unit) lines.push(`Ny mengde: ${quantity} ${unit}`);
      const note = payloadString(payload, "note");
      if (note) lines.push(`Notat på linjen: «${note}»`);
      break;
    }
    case "correct_from_source": {
      lines.push(...describeDecisionInput({ action: "set_quantity", structuredPayload: payload }));
      if (payload?.note === "") lines.push("Notatet på linjen er fjernet");
      lines.push(...describeDecisionInput({ action: "edit_steps", structuredPayload: payload }));
      const source = payloadString(payload, "sourceText");
      if (source) lines.push(`Kilden sier: «${source}»`);
      break;
    }
    case "add_ingredient": {
      const id = payloadString(payload, "ingredientId");
      const quantity = payloadNumber(payload, "displayQuantity");
      const unit = payloadString(payload, "countedUnit") ?? payloadString(payload, "displayUnit");
      if (id) lines.push(`Ny linje: ${nameOf(id)}, ${quantity ?? "?"} ${unit ?? ""}`.trim());
      const source = payloadString(payload, "sourceText");
      if (source) lines.push(`Kilden sier: «${source}»`);
      break;
    }
    case "set_edible_weight": {
      const fraction = payloadNumber(payload, "fraction");
      const water = DecidedCookingWater.safeParse(payload?.cookingWater);
      if (water.success) lines.push(upperFirst(COOKING_WATER_LABELS_NB[water.data]));
      else if (fraction === 1) lines.push("Hele vekten spises");
      else if (fraction !== undefined)
        lines.push(
          `${Math.round(fraction * 100)} % av vekten spises (${payloadString(payload, "productEan") ? "butikkvaren, uten væske" : "Matvaretabellen"})`,
        );
      break;
    }
    case "set_coating": {
      const roles = CoatingAssignment.array().safeParse(payload?.assignments);
      for (const { ingredientId, role } of roles.success ? roles.data : []) {
        lines.push(
          role === "none"
            ? COATING_ROLE_LABELS_NB.none
            : `${nameOf(ingredientId)}: ${COATING_ROLE_LABELS_NB[role]}`,
        );
      }
      break;
    }
    case "set_servings": {
      const servings = payloadNumber(payload, "servings");
      if (servings !== undefined)
        lines.push(`Vises som ${servingsLabel({ servings, servingsEstimated: true })}`);
      break;
    }
    case "set_portions": {
      const decision = PortionDecision.safeParse(payload);
      if (decision.success)
        lines.push(
          `${portionCount(decision.data.review.servings)}: ${decision.data.review.reason}`,
        );
      break;
    }
    case "choose_match": {
      const id = payloadString(payload, "matchedIngredientId");
      const variety = payloadString(payload, "variety");
      if (id) lines.push(`Valgt ingrediens: ${nameOf(id)}${variety ? ` (${variety})` : ""}`);
      break;
    }
    case "edit_steps": {
      const steps = payloadList(payload, "steps");
      if (steps.length > 0) {
        lines.push(
          steps.length === 1
            ? "Ny fremgangsmåte: 1 steg"
            : `Ny fremgangsmåte: ${steps.length} steg`,
        );
      }
      const equipment = payloadList(payload, "equipment");
      if (equipment.length > 0) lines.push(`Ny utstyrsliste: ${equipment.join(", ")}`);
      break;
    }
    case "enter_data": {
      const value = payloadNumber(payload, "value");
      const unit = payloadString(payload, "valueUnit");
      const basis = payloadString(payload, "valueBasis");
      if (value !== undefined && unit) {
        lines.push(`Tall: ${value.toLocaleString("nb-NO")} ${unit}${basis ? ` (${basis})` : ""}`);
      }
      const sourceTitle = payloadString(payload, "sourceTitle");
      if (sourceTitle) lines.push(`Kilde: ${sourceTitle}`);
      break;
    }
    case "borrow_data": {
      if (input.freeText) lines.push(`Lånes fra: ${nameOf(input.freeText.trim())}`);
      break;
    }
    case "link_subrecipe": {
      const id = payloadString(payload, "subRecipeId");
      if (id) lines.push(`Underoppskrift: ${id}`);
      break;
    }
    case "incorporate_subrecipe": {
      if (input.freeText) {
        const firstLine = input.freeText.trim().split("\n")[0] ?? "";
        lines.push(
          `Underoppskrift sendt inn: «${firstLine.slice(0, 60)}${firstLine.length > 60 ? "…" : ""}»`,
        );
      }
      break;
    }
    default:
      break;
  }
  if (input.notes?.trim()) lines.push(`Beskjed til neste kjøring: «${input.notes.trim()}»`);
  return lines;
}

/** Blokkere først, ellers stabil rekkefølge (som detektert). Ren funksjon. */
export function sortBlockersFirst(issues: readonly ReviewIssue[]): ReviewIssue[] {
  return [...issues].sort((a, b) => {
    if (a.severity === b.severity) return 0;
    return a.severity === "blocker" ? -1 : 1;
  });
}
