import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

/** En ingredienslinje slik agenten skal referere den (på posisjon, ikke ingrediens-id). */
export interface GuidedStepIngredientContext {
  /** 0-basert posisjon i oppskriftens ingrediensliste (stabil linjereferanse). */
  position: number;
  name: string;
  displayQuantity: number;
  displayUnit: string;
  /** Ingredienskategori (for gruppering i «finn frem»), f.eks. «grønnsak», «krydder». */
  category?: string;
  /** Tilberedningsnotat fra oppskriften, f.eks. «revet». */
  note?: string;
}

export interface GuidedStepGenerationContext {
  recipeTitle: string;
  ingredients: GuidedStepIngredientContext[];
  /** Fritekst-fremgangsmåten fra oppskriften (ett steg per element). */
  freeformSteps: string[];
}

/** Formaterer én ingredienslinje for prompten. */
function formatIngredient(line: GuidedStepIngredientContext): string {
  const category = line.category ? `, kategori: ${line.category}` : "";
  const note = line.note ? ` (${line.note})` : "";
  return `  [${line.position}] ${line.displayQuantity} ${line.displayUnit} ${line.name}${note}${category}`;
}

/**
 * Versjonert prompt for å la en agent gjøre en oppskrift om til STRUKTURERTE steg (`RecipeStep[]`,
 * ADR 0026) for den veiledede matlagingsmodusen. Bygger KUN tekst – ingen API-kall.
 *
 * Prompten koder inn fire-seksjons-flyten (Ingredienser → Utstyr → Forberedelser → Tilbereding),
 * mise en place, utstyrsutledning og kategorisert «finn frem», slik at den er klar når en modell
 * senere kobles på. Output skal være `needs_review` (agent-vurdering, ikke kildefakta).
 */
export function guidedStepGenerationPrompt(ctx: GuidedStepGenerationContext): string {
  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.guidedStepGeneration})`,
    "Gjør oppskriften under om til STRUKTURERTE steg for en veiledet matlagingsmodus. Produser ETT",
    "JSON-objekt med formen beskrevet under «Utdata-form», der `steps` er en ordnet liste der hvert",
    "element validerer mot RecipeStep-skjemaet i @etisk-mat/domain.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "",
    "## Rekkefølge (fire faser)",
    "Bygg stegene i denne rekkefølgen, slik at brukeren klargjør alt før varmebehandling (mise en place):",
    "1. INGREDIENSER: ett `gather_ingredients`-steg som ber brukeren finne frem alt. Grupper gjerne",
    "   teksten etter kategori (alle kryddere/grønnsaker/oljer samlet). Referer hver linje i",
    "   `ingredientRefs` via `recipeIngredientPosition`.",
    "2. UTSTYR: ett `gather_equipment`-steg. UTLED nødvendig utstyr fra stegene (panne, kjele, bolle,",
    "   målebeger, kjøkkenvekt, ovn …), INKLUDERT antall mellomlagringsbeholdere (f.eks. «3 småskåler til",
    "   krydder, 1 bolle til hakket løk»). List utstyret i `equipment`.",
    "3. FORBEREDELSER: `prep`/`measure`-steg for hvordan hver ingrediens klargjøres FØR tilberedning",
    "   (hakke, rive, måle opp, blande krydder i merkede skåler).",
    "4. TILBEREDING: `cook`/`bake`/`combine`/`wait`/`rest`/`serve`-steg for selve matlagingen med de",
    "   klargjorte ingrediensene. Legg `preheat` tidlig nok til at ovnen er varm i tide.",
    "",
    "## Felt per steg (RecipeStep)",
    "- `id` (stabil), `order` (0-basert, fortløpende), `kind` (ett av: preheat, gather_ingredients,",
    "  gather_equipment, prep, measure, combine, cook, bake, wait, rest, serve, note).",
    "- `text`: brukerrettet instruksjon på norsk bokmål (ALLTID påkrevd).",
    "- `ingredientRefs`: linjene steget gjelder, hver med `recipeIngredientPosition` (IKKE ingrediens-id,",
    "  siden samme ingrediens kan stå på flere linjer). Oppgi `displayQuantity`+`displayUnit` sammen når",
    "  steget ber om en bestemt mengde (oppmåling/veiing).",
    "- `equipment`: utstyr steget krever.",
    "- `timer`: `{ durationSeconds, label, optional }` når steget har en varighet. Flere steg kan ha timer.",
    "- `dependsOn`: id-er steget forutsetter (la et steg kunne skje mens en timer går).",
    "- `sensoryCue`: sensorisk tegn («til løken er blank») der det er bedre enn ren tid.",
    "",
    "## Utdata-form",
    "Returner ETT JSON-objekt (ikke en bar liste):",
    "{",
    '  "steps": [ /* RecipeStep, i rekkefølge */ ],',
    '  "confidence": 0.0,            // 0–1: agentens tiltro til tolkningen',
    '  "status": "needs_review"      // livssyklus; aldri "published" direkte',
    "}",
    "`confidence` og `status` hører til KONVOLUTTEN, ikke til det enkelte steget – de er ikke felt i",
    "RecipeStep-skjemaet.",
    "",
    "## Viktig",
    "- Ikke dikt opp ingredienser eller steg som ikke følger av oppskriften.",
    "- Tolkningen er en modell-vurdering: sett `confidence` og `status: \"needs_review\"` i konvolutten.",
    "",
    `## Oppskrift: ${ctx.recipeTitle}`,
    "Ingredienser (posisjon i klammer):",
    ...ctx.ingredients.map(formatIngredient),
    "",
    "Fremgangsmåte (fritekst):",
    ...ctx.freeformSteps.map((step, index) => `  ${index + 1}. ${step}`),
  ].join("\n");
}
