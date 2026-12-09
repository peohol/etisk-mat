import type { ReviewIssue, ReviewResolutionAction } from "@etisk-mat/domain";

/**
 * Klartekst-oppsummering av en lagret review-beslutning for de grønne problemkortene (ADR 0160):
 * hva admin la inn, og hva som skjer videre. Rene funksjoner uten I/O – navneoppslag injiseres.
 */

/** Beslutningens inndata slik kortet trenger dem (delmengde av `ReviewResolution`/audit-snapshot). */
export interface DecisionInputView {
  action: ReviewResolutionAction;
  freeText?: string;
  structuredPayload?: Record<string, unknown>;
  notes?: string;
}

/** Kort etikett per handling (grønt kort + gjenåpne-forhåndsvalg). Dagligdags norsk. */
export const DECISION_ACTION_LABEL: Record<ReviewResolutionAction, string> = {
  set_quantity: "Mengde satt",
  accept_unspecified: "Godtatt uten mengde",
  remove: "Fjernet",
  dismiss: "Avvist – ikke et problem",
  requeue: "Sendes til ny gjennomkjøring",
  choose_match: "Ingrediens valgt",
  enter_data: "Tall lagt inn",
  borrow_data: "Næring lånes",
  incorporate_subrecipe: "Underoppskrift sendt inn",
  link_subrecipe: "Koblet til underoppskrift",
  edit_steps: "Fremgangsmåte rettet",
};

function payloadString(payload: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = payload?.[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function payloadNumber(payload: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = payload?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function payloadList(payload: Record<string, unknown> | undefined, key: string): string[] {
  const value = payload?.[key];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/**
 * «Hva du la inn»-linjer for et avgjort problem – konkrete verdier fra beslutningen, i klartekst.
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
    case "choose_match": {
      const id = payloadString(payload, "matchedIngredientId");
      if (id) lines.push(`Valgt ingrediens: ${nameOf(id)}`);
      break;
    }
    case "edit_steps": {
      const steps = payloadList(payload, "steps");
      if (steps.length > 0) {
        lines.push(steps.length === 1 ? "Ny fremgangsmåte: 1 steg" : `Ny fremgangsmåte: ${steps.length} steg`);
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
        lines.push(`Underoppskrift sendt inn: «${firstLine.slice(0, 60)}${firstLine.length > 60 ? "…" : ""}»`);
      }
      break;
    }
    default:
      break;
  }
  if (input.notes?.trim()) lines.push(`Beskjed til neste kjøring: «${input.notes.trim()}»`);
  return lines;
}

/**
 * «Hva skjer videre»-tekst per handling (grønt kort): forklarer i klartekst når og hvordan
 * beslutningen slår inn. Alle endringer effektueres ved neste gjennomkjøring (apply-laget).
 */
export function decisionNextStepText(input: DecisionInputView): string {
  const hasMessage = Boolean(input.notes?.trim());
  switch (input.action) {
    case "set_quantity":
      return "Den nye mengden legges inn i oppskriften ved neste gjennomkjøring, og skårene beregnes på nytt. Visningen over er allerede oppdatert med endringen.";
    case "remove":
      return "Dette fjernes fra oppskriften ved neste gjennomkjøring. Visningen over er allerede oppdatert med endringen.";
    case "dismiss":
      return "Problemet er avklart uten endring – oppskriften røres ikke, og punktet regnes som ferdig vurdert.";
    case "requeue":
      return hasMessage
        ? "Oppskriften settes opp på nytt av systemet ved neste gjennomkjøring, og beskjeden din følger med til den som setter den opp."
        : "Oppskriften settes opp på nytt av systemet ved neste gjennomkjøring.";
    case "choose_match":
      return "Linjen kobles til den valgte ingrediensen ved neste gjennomkjøring, og næring, miljø, pris og skårer beregnes på nytt.";
    case "enter_data":
      return "Tallet lagres som kildebelagt data, og skårene beregnes på nytt ved neste gjennomkjøring.";
    case "borrow_data":
      return "Næringen lånes inn (tydelig merket, med lavere sikkerhet) og skårene beregnes på nytt ved neste gjennomkjøring.";
    case "incorporate_subrecipe":
      return "Underoppskriften legges i innboksen og tas inn som en egen rett gjennom systemet.";
    case "link_subrecipe":
      return "Linjen kobles til underoppskriften ved neste gjennomkjøring, og skårene beregnes fra dens råvarer.";
    case "edit_steps":
      return "Den nye fremgangsmåten tas i bruk ved neste gjennomkjøring, og de veiledede stegene lages på nytt fra den.";
    default:
      return "Beslutningen tas i bruk ved neste gjennomkjøring.";
  }
}

/**
 * Endrer beslutningen selve visningen av oppskriften ØVERST på siden umiddelbart? (Kun handlingene
 * den deterministiske forhåndsberegningen faktisk anvender på oppskriften – speiler apply-laget.)
 */
export function decisionUpdatesPreview(action: ReviewResolutionAction): boolean {
  return (
    action === "set_quantity" ||
    action === "remove" ||
    action === "choose_match" ||
    action === "link_subrecipe" ||
    action === "edit_steps" ||
    action === "enter_data"
  );
}

/** Sorterer kort-rekkefølgen: blokkere først, ellers stabil (som detektert). Ren funksjon. */
export function sortIssuesForCards(issues: readonly ReviewIssue[]): ReviewIssue[] {
  return [...issues].sort((a, b) => {
    if (a.severity === b.severity) return 0;
    return a.severity === "blocker" ? -1 : 1;
  });
}
