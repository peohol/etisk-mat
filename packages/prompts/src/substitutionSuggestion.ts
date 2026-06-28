import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

/** En ingredienslinje slik agenten skal referere den (på posisjon, ikke ingrediens-id). */
export interface SubstitutionSuggestionIngredientContext {
  /** 0-basert posisjon i oppskriftens ingrediensliste (stabil linjereferanse). */
  position: number;
  /** Ingrediens-id-en linjen bruker i dag (et alternativ kan ALDRI være den samme). */
  ingredientId: string;
  name: string;
  /** Utelates for linjer med uspesifisert mengde (ADR 0054) – oppgis ellers sammen med enheten. */
  displayQuantity?: number;
  displayUnit?: string;
  /** Ingredienskategori, f.eks. «grønnsak», «olje». */
  category?: string;
  /** Tilberedningsnotat fra oppskriften, f.eks. «smeltet». */
  note?: string;
}

/** En kandidat-ingrediens fra korpuset som agenten KAN velge som erstatning (ingen frie id-er). */
export interface SubstitutionSuggestionCandidate {
  id: string;
  name: string;
  category?: string;
}

export interface SubstitutionSuggestionContext {
  recipeTitle: string;
  ingredients: SubstitutionSuggestionIngredientContext[];
  /**
   * Kjente ingredienser i korpuset agenten kan foreslå som erstatning. Agenten skal KUN bruke id-er
   * herfra – ingen oppdiktede id-er (jf. «velg match» mot korpuset, ADR 0118).
   */
  availableIngredients: SubstitutionSuggestionCandidate[];
}

/** Formaterer én ingredienslinje for prompten. Uspesifiserte mengder (ADR 0054) har ingen mengde. */
function formatIngredient(line: SubstitutionSuggestionIngredientContext): string {
  const category = line.category ? `, kategori: ${line.category}` : "";
  const note = line.note ? ` (${line.note})` : "";
  const quantity =
    line.displayQuantity !== undefined && line.displayUnit !== undefined
      ? `${line.displayQuantity} ${line.displayUnit} `
      : "";
  return `  [${line.position}] ${quantity}${line.name} {id: ${line.ingredientId}}${note}${category}`;
}

/** Formaterer én kandidat-ingrediens. */
function formatCandidate(candidate: SubstitutionSuggestionCandidate): string {
  const category = candidate.category ? `, kategori: ${candidate.category}` : "";
  return `  - ${candidate.name} {id: ${candidate.id}}${category}`;
}

/**
 * Versjonert prompt for å la en agent FORESLÅ linjenivå-substitusjoner for en oppskrift (ADR 0124).
 * Bygger KUN tekst – ingen API-kall.
 *
 * Output er en MODELL-VURDERING (tekst-tolkning av hvilke ingredienser som kan erstatte hverandre),
 * ikke kildefakta, og går gjennom review før det ev. blir en publisert `IngredientSubstitution`.
 * Derfor skal `status` alltid være `needs_review`, og hvert forslag har sin egen `confidence`.
 */
export function substitutionSuggestionPrompt(ctx: SubstitutionSuggestionContext): string {
  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.substitutionSuggestion})`,
    "Foreslå realistiske ingrediens-SUBSTITUSJONER for oppskriften under: hvilke ingredienslinjer kan",
    "byttes ut, og med hva. Produser ETT JSON-objekt med formen beskrevet under «Utdata-form», der",
    "`suggestions` validerer mot SubstitutionSuggestionResult-skjemaet i @etisk-mat/domain.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "",
    "## Avgrensning (viktig)",
    "- Dette er KUN tekst-tolkning: foreslå hvilken ingrediens som kan erstatte hvilken, og hvorfor.",
    "- IKKE produser deterministiske faktatall (næring, miljø, dyrevelferd, pris, masse, tetthet). Slike",
    "  tall hentes av kode fra kilder, aldri av deg.",
    "- Referer hver linje på POSISJON (`recipeIngredientPosition`), ikke på navn – samme ingrediens kan",
    "  stå på flere linjer.",
    "- Bruk KUN ingrediens-id-er fra «Tilgjengelige erstatninger» under. Ikke dikt opp id-er.",
    "- Et alternativ kan ALDRI være den samme ingrediensen som linjen allerede bruker.",
    "- Hver linje får HØYST ett forslag; samle alle alternativene for én linje i ett forslag, i",
    "  prioritert rekkefølge (beste først).",
    "- Foreslå bare linjer der en substitusjon er reell og nyttig. Tving ikke frem forslag for alle",
    "  linjer; salt/vann/lignende har sjelden en meningsfull erstatning.",
    "- `ratio` er en valgfri KULINARISK mengdejustering (1,0 = 1:1) – utelat den når 1:1 er greit.",
    "  Det er en tilberedningsvurdering, ikke et fakta­tall fra en kilde.",
    "",
    "## Felt per forslag (SubstitutionSuggestion)",
    "- `recipeIngredientPosition`: 0-basert linjeposisjon forslaget gjelder.",
    "- `alternatives`: prioritert liste, minst ett. Hvert alternativ: `ingredientId` (fra korpuset),",
    "  valgfri `ratio` (positivt tall) og valgfri `note` (kort tilberedningsforbehold, norsk bokmål).",
    "- `rationale`: kort begrunnelse på norsk bokmål, f.eks. «for en plantebasert variant».",
    "- `confidence`: 0–1, din tiltro til nettopp dette forslaget.",
    "",
    "## Utdata-form",
    "Returner ETT JSON-objekt (ikke en bar liste):",
    "{",
    '  "suggestions": [ /* SubstitutionSuggestion, ett per linje du foreslår for */ ],',
    '  "status": "needs_review"      // livssyklus; aldri "published" direkte',
    "}",
    "`status` hører til KONVOLUTTEN. `confidence` settes per forslag (ikke på konvolutten).",
    "",
    `## Oppskrift: ${ctx.recipeTitle}`,
    "Ingredienser (posisjon i klammer, gjeldende id i krøllparentes):",
    ...ctx.ingredients.map(formatIngredient),
    "",
    "Tilgjengelige erstatninger (velg `ingredientId` herfra):",
    ...ctx.availableIngredients.map(formatCandidate),
  ].join("\n");
}
