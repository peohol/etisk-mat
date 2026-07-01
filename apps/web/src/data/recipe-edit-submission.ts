// Bygger innsendingsteksten for en AGENT-SPORS redigering av en publisert oppskrift (ADR 0132, slice 5).
//
// Endringer som ikke kan utføres deterministisk (ny ingrediens som må hentes inn, endret utstyr, omskrevet
// stegtekst, eller fjerning av en ingrediens et steg refererer til) sendes som en re-køet kandidat gjennom
// pipelinen (ADR 0052/0053) via admin-innboksen (`recipe_submissions`, ADR 0110/0116). Denne modulen
// rendrer den GJELDENDE oppskriften + en tydelig «endringer admin ber om»-seksjon til rå tekst, slik at
// pipelinens ekstraksjons-/standardiseringssteg har både grunnlaget og intensjonen. Rent og testbart –
// ingen I/O, ingen LLM (kun tekst-sammenstilling; agenten tolker).

import type { DisplayUnit } from "@etisk-mat/domain";

/** Én fritekst ny ingrediens admin ber om (finnes ikke i korpuset ennå). */
export interface NewIngredientRequest {
  name: string;
  displayQuantity?: number;
  displayUnit?: DisplayUnit;
  note?: string;
}

/** De agent-spors endringene admin ber om for én oppskrift. */
export interface AgentTrackEdits {
  newIngredients: NewIngredientRequest[];
  addedEquipment: string[];
  removedEquipment: string[];
  /** Hele den omskrevne fremgangsmåten (ett steg per element), hvis admin skrev den om. */
  rewrittenSteps?: string[];
  /** Navnene på ingredienslinjer admin fjernet som brukes i et tilberedningssteg. */
  removedStepIngredients: string[];
}

/** Har settet minst én agent-spors endring? (Ellers er det ingenting å overlate til agentene.) */
export function hasAgentTrackEdits(edits: AgentTrackEdits): boolean {
  return (
    edits.newIngredients.length > 0 ||
    edits.addedEquipment.length > 0 ||
    edits.removedEquipment.length > 0 ||
    (edits.rewrittenSteps?.length ?? 0) > 0 ||
    edits.removedStepIngredients.length > 0
  );
}

export interface RecipeEditSubmissionInput {
  title: string;
  slug: string;
  /** Kort kildeetikett (navn/URL) for provenans-notatet, hvis kjent. */
  sourceLabel?: string;
  /** Gjeldende ingredienslinjer, ferdig gjengitt (f.eks. «2 fedd hvitløk»). */
  currentIngredients: string[];
  currentEquipment: string[];
  currentSteps: string[];
  edits: AgentTrackEdits;
}

/** Gjengir én ny-ingrediens-forespørsel som en menneskelesbar linje. */
function renderNewIngredient(request: NewIngredientRequest): string {
  const amount =
    request.displayQuantity !== undefined && request.displayUnit !== undefined
      ? `${request.displayQuantity} ${request.displayUnit} `
      : "";
  const note = request.note ? ` (${request.note})` : "";
  return `${amount}${request.name}${note}`.trim();
}

/** Nummerert liste (1-basert), ett element per linje. */
function numbered(items: readonly string[]): string {
  return items.map((item, index) => `${index + 1}. ${item}`).join("\n");
}

/** Punktliste, ett element per linje. */
function bulleted(items: readonly string[]): string {
  return items.map((item) => `- ${item}`).join("\n");
}

/**
 * Bygger den rå innsendingsteksten for en agent-spors oppskriftsredigering. Inneholder HELE den gjeldende
 * oppskriften (så pipelinen kan produsere en komplett oppskrift) etterfulgt av en eksplisitt liste over
 * endringene admin ber om. Norsk bokmål.
 */
export function buildRecipeEditSubmissionText(input: RecipeEditSubmissionInput): string {
  const { title, slug, sourceLabel, currentIngredients, currentEquipment, currentSteps, edits } =
    input;

  const sections: string[] = [];

  sections.push(title);

  const provenance = sourceLabel ? ` Opprinnelig kilde: ${sourceLabel}.` : "";
  sections.push(
    `(Redigert versjon av den publiserte oppskriften «${title}» (${slug}).${provenance} ` +
      "Endringene nederst er bedt om av admin og skal innarbeides ved standardiseringen.)",
  );

  if (currentIngredients.length > 0) {
    sections.push(`Ingredienser:\n${bulleted(currentIngredients)}`);
  }
  if (currentEquipment.length > 0) {
    sections.push(`Utstyr:\n${bulleted(currentEquipment)}`);
  }
  if (currentSteps.length > 0) {
    sections.push(`Fremgangsmåte:\n${numbered(currentSteps)}`);
  }

  const requested: string[] = [];
  for (const request of edits.newIngredients) {
    requested.push(`Legg til ny ingrediens (hentes inn kildebelagt): ${renderNewIngredient(request)}.`);
  }
  for (const name of edits.addedEquipment) requested.push(`Legg til utstyr: ${name}.`);
  for (const name of edits.removedEquipment) requested.push(`Fjern utstyr: ${name}.`);
  for (const name of edits.removedStepIngredients) {
    requested.push(`Fjern ingrediensen «${name}» (brukt i et steg) og rydd fremgangsmåten deretter.`);
  }
  if (edits.rewrittenSteps && edits.rewrittenSteps.length > 0) {
    requested.push(`Erstatt fremgangsmåten med:\n${numbered(edits.rewrittenSteps)}`);
  }

  if (requested.length > 0) {
    sections.push(`Endringer admin ber om:\n${bulleted(requested)}`);
  }

  return sections.join("\n\n");
}
