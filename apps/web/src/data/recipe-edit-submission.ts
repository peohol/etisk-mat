// Bygger innsendingsteksten for en AGENT-SPORS redigering av en publisert oppskrift (ADR 0132, slice 5).
//
// Endringer som ikke kan utføres deterministisk (ny ingrediens som må hentes inn, endret utstyr, omskrevet
// stegtekst, eller fjerning av en ingrediens et steg refererer til) sendes som en re-køet kandidat gjennom
// pipelinen (ADR 0052/0053) via admin-innboksen (`recipe_submissions`, ADR 0110/0116). Denne modulen
// rendrer den ØNSKEDE (fullt redigerte) oppskriften til rå tekst pluss et par kontekst-notater, slik at
// pipelinens ekstraksjons-/standardiseringssteg har både målbildet og intensjonen.
//
// VIKTIG (Codex P1 på #428): når admin blander umiddelbare endringer (mengde/enhet, kjent tillegg,
// fjerning av en ikke-steg-linje) med agent-endringer i ÉN innsending, går HELE settet til agent-sporet.
// Da må de umiddelbare endringene være ANVENDT i den rendrede oppskriften – ellers går de stille tapt.
// Kalleren sender derfor de ferdig-redigerte listene hit, ikke originalene.
//
// Rent og testbart – ingen I/O, ingen LLM (kun tekst-sammenstilling; agenten tolker).

import type { DisplayUnit } from "@etisk-mat/domain";

/** Én fritekst ny ingrediens admin ber om (finnes ikke i korpuset ennå). */
export interface NewIngredientRequest {
  name: string;
  displayQuantity?: number;
  displayUnit?: DisplayUnit;
  note?: string;
}

/** De agent-spors endringene admin ber om for én oppskrift (driver ruting + kontekst-notater). */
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

/** Gjengir én ny-ingrediens-forespørsel som en ingredienslinje (mengde valgfri). */
export function renderNewIngredientLine(request: NewIngredientRequest): string {
  const amount =
    request.displayQuantity !== undefined && request.displayUnit !== undefined
      ? `${request.displayQuantity} ${request.displayUnit} `
      : "";
  const note = request.note ? ` (${request.note})` : "";
  return `${amount}${request.name}${note}`.trim();
}

export interface RecipeEditSubmissionInput {
  title: string;
  slug: string;
  /** Kort kildeetikett (navn/URL) for provenans-notatet, hvis kjent. */
  sourceLabel?: string;
  /** Den ØNSKEDE ingredienslista, ferdig redigert og gjengitt (umiddelbare endringer + nye linjer). */
  ingredients: string[];
  /** Ønsket utstyrsliste (fjern/legg til allerede anvendt). */
  equipment: string[];
  /** Ønsket fremgangsmåte (omskrevet hvis admin skrev den om, ellers dagens). */
  steps: string[];
  /** Kontekst-notater til agenten (ny ingrediens må hentes inn, fjernet steg-brukt ingrediens, …). */
  notes: string[];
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
 * Bygger den rå innsendingsteksten for en agent-spors oppskriftsredigering. Inneholder HELE den ønskede
 * (ferdig redigerte) oppskriften – så både umiddelbare og agent-endringer er reflektert – etterfulgt av
 * kontekst-notater. Norsk bokmål.
 */
export function buildRecipeEditSubmissionText(input: RecipeEditSubmissionInput): string {
  const { title, slug, sourceLabel, ingredients, equipment, steps, notes } = input;
  const sections: string[] = [];

  sections.push(title);

  const provenance = sourceLabel ? ` Opprinnelig kilde: ${sourceLabel}.` : "";
  sections.push(
    `(Redigert versjon av den publiserte oppskriften «${title}» (${slug}).${provenance} ` +
      "Ingredienser, utstyr og fremgangsmåte under er slik admin ønsker dem etter redigeringen.)",
  );

  if (ingredients.length > 0) sections.push(`Ingredienser:\n${bulleted(ingredients)}`);
  if (equipment.length > 0) sections.push(`Utstyr:\n${bulleted(equipment)}`);
  if (steps.length > 0) sections.push(`Fremgangsmåte:\n${numbered(steps)}`);
  if (notes.length > 0) sections.push(`Merknader fra admin:\n${bulleted(notes)}`);

  return sections.join("\n\n");
}
