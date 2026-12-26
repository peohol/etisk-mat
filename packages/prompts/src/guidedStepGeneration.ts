import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

/** En ingredienslinje slik agenten skal referere den (på posisjon, ikke ingrediens-id). */
export interface GuidedStepIngredientContext {
  /** 0-basert posisjon i oppskriftens ingrediensliste (stabil linjereferanse). */
  position: number;
  name: string;
  /** Utelates for linjer med uspesifisert mengde (ADR 0054) – oppgis ellers sammen med enheten. */
  displayQuantity?: number;
  displayUnit?: string;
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
  /** Ingredienser som er tatt ut av oppskriften, men som fremgangsmåten fortsatt kan nevne. */
  removedIngredients?: string[];
  /**
   * Beskjeder fra redaksjonen (admin) fra forrige vurderingsrunde (ADR 0160), ferdig formatert som
   * «kontekst: beskjed»-linjer. Flettes inn som en egen, tydelig seksjon i prompten så agenten
   * faktisk tar hensyn til dem ved re-kjøring. Utelatt/tom ⇒ ingen seksjon (uendret prompt).
   */
  adminInstructions?: string[];
}

/** Formaterer én ingredienslinje for prompten. Uspesifiserte mengder (ADR 0054) har ingen mengde. */
function formatIngredient(line: GuidedStepIngredientContext): string {
  const category = line.category ? `, kategori: ${line.category}` : "";
  const note = line.note ? ` (${line.note})` : "";
  const quantity =
    line.displayQuantity !== undefined && line.displayUnit !== undefined
      ? `${line.displayQuantity} ${line.displayUnit} `
      : "";
  return `  [${line.position}] ${quantity}${line.name}${note}${category}`;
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
    "   (hakke, rive, måle opp). Skriv ALLTID inn i selve trinnteksten hvor det klargjorte legges – i",
    "   en navngitt mellomlagringsbeholder («Hakk løken og ha den i en bolle.») – ikke bare på",
    "   utstyrslisten (R11).",
    "4. TILBEREDING: `cook`/`bake`/`combine`/`wait`/`rest`/`serve`-steg for selve matlagingen med de",
    "   klargjorte ingrediensene. Legg `preheat` tidlig nok til at ovnen er varm i tide. Skriv",
    "   trinnene slik at det fremgår HVILKET utstyr/beholder som brukes når («hell innholdet i",
    "   krydderskålen i kjelen», R11).",
    "",
    "## Beholder-/utstyrsregler (R1–R13, ADR 0052/0154 – følg disse NØYAKTIG)",
    "- R1: Alle ingredienser som ikke brukes umiddelbart, får en mellomlagringsbeholder (bolle,",
    "  boks med lokk, målebeger, glass e.l.).",
    "- R2: Kuttede grønnsaker → beholder. Oppmålt krydder → små beholdere. Oppmålte væsker →",
    "  målebeger/glass.",
    "- R3: Ingredienser som tilsettes på ULIKE trinn i tilberedingen, blandes ALDRI i samme beholder.",
    "- R4: Ingredienser som tilsettes samtidig, kan dele beholder – med forbeholdene R5–R7.",
    "- R5: Tørt og vått aldri i samme beholder, med mindre oppskriften eksplisitt blander dem.",
    "- R6: Krydder kan kun deles med annet krydder som tilsettes samtidig; aldri i samme beholder",
    "  som ikke-krydderingredienser.",
    "- R7: Væsker kan kun deles med andre væsker som tilsettes samtidig.",
    "- R8: Utstyrslisten skal være komplett (inkludert alle beholderne fra R1–R7). Trinnene skal",
    "  referere IKKE-IMPLISITT utstyr (mellomlagringsbeholdere, kokekar, ovn og spesialutstyr som",
    "  blender, mandolin, foodprosessor) slik at brukeren vet hva som brukes når. Selvforklarende",
    "  standardredskap (kniv, skjærefjøl, rivjern, måleskjeer, kjøkkenvekt, stekepanne, stekespade)",
    "  skrives derimot IKKE inn i trinnteksten – de står KUN på lista (R11/R13). Skillet: er bruken",
    "  gitt av selve handlingen? → implisitt, kun på lista. Krever den en forklaring (en beholder å",
    "  fylle, et apparat å slå på)? → skriv den inn i trinnet OG på lista. Dette motsier ikke R11/R13.",
    "- R9: Anta standard kjøkkenutstyr; ikke innfør spesialutstyr uten grunnlag i trinnene.",
    "- R10: UTLED IMPLISITT UTSTYR fra handlingene, selv når oppskriften ikke nevner det:",
    "  kutting/hakking/deling → kniv + skjærefjøl; koking → kjele/gryte; steking → stekepanne",
    "  (i ovn: stekebrett eller ildfast form); skylling → dørslag eller bolle; koking der",
    "  kokevannet helles av (pasta, poteter, linser) → dørslag; veiing → kjøkkenvekt; oppmåling",
    "  av væske → målebeger; oppmåling av ts/ss → måleskjeer; riving → rivjern; visping → visp;",
    "  røring → sleiv eller slikkepott; mosing → stamper. Bruk samme prinsipp for lignende",
    "  handlinger som ikke er listet her.",
    "- R11: SKRIV BEHOLDERBRUKEN INN I SELVE TRINNTEKSTEN (`text`), ikke bare på utstyrslisten – det",
    "  er hovedpoenget med forberedelsesstegene. Hvert forberedelsessteg avsluttes med hvor det",
    "  klargjorte havner, med navngitt beholder: «Hakk løken og ha den i en bolle.», «Hakk hvitløk",
    "  og ingefær og ha dem i en felles bolle.», «Mål opp krydderne i en egen liten skål.».",
    "  Tilberedingstrinnene henter eksplisitt fra de navngitte beholderne («tilsett innholdet i",
    "  hvitløksbollen»). MOTSATT: selvforklarende standardredskap skrives IKKE inn i trinnteksten –",
    "  at man kutter med kniv på skjærefjøl eller steker i panne med stekespade er åpenbart og hører",
    "  kun hjemme på utstyrslisten (R10). Det er nettopp mise en place i beholdere folk flest hopper",
    "  over, og som appen skal lære dem; derfor er den ALLTID eksplisitt i trinnteksten.",
    "Utled antall beholdere ved å gruppere ingrediensene etter hvilket trinn de tilsettes i, og",
    "navngi beholderne konsekvent i både forberedelses- og tilberedingsstegene.",
    "- R12: KOBLE beholderne MASKINLESBART, ikke bare i teksten. Forberedelsessteget som fyller en",
    "  beholder lister den i `introducesContainers` med en stabil `id` og et `label` (samme navn som i",
    '  teksten, f.eks. `{ "id": "lokbolle", "label": "løkbolle" }`). Tilberedingssteget som henter fra',
    "  den lister SAMME `id` i `usesContainerIds` (kun id-en, ikke etiketten). Reglene: hver beholder",
    "  innføres NØYAKTIG ÉN gang (én `introducesContainers`-oppføring i ett steg), den innføres FØR den",
    "  brukes, og hver innført beholder brukes i minst ett senere steg. Bruk ikke `usesContainerIds` for",
    "  en beholder som ikke er innført. Etiketten defineres KUN der beholderen innføres.",
    "- R13: KONSISTENTE UTSTYRSNAVN. Bruk SAMME substantiv for et utstyr i trinnteksten som på",
    "  utstyrslisten (skriver du «kjele» på listen, heter det «kjelen» i trinnet – ikke «gryten»).",
    "  Alt kokekar (kjele, gryte, stekepanne, stekebrett, langpanne, ildfast form), alle beholdere",
    "  (boller, skåler, målebeger) og ovnen som brukes i et trinn SKAL stå på utstyrslisten (R8).",
    "  Standard håndredskap (kniv, skjærefjøl, sleiv, stekespade, måleskjeer, kjøkkenvekt) står KUN",
    "  på utstyrslisten og skrives ikke inn i trinnteksten (R11) – de er implisert av handlingen.",
    "  Navnet slutter på det vanlige ordet for tingen, i ubestemt form, med antall og størrelse foran:",
    "  «løkbolle», «stor gryte», «2 målebegre», «liten skål til krydder». Appen setter kategorien (kniver,",
    "  redskaper, boller …) ut fra navnet, så ikke skriv kategorier. En beholder har SAMME navn i",
    "  `equipment` og som `label` i `introducesContainers`.",
    "",
    "## Felt per steg (RecipeStep)",
    "- `id` (stabil), `order` (0-basert, fortløpende), `kind` (ett av: preheat, gather_ingredients,",
    "  gather_equipment, prep, measure, combine, cook, bake, wait, rest, serve, note).",
    "- `text`: brukerrettet instruksjon på norsk bokmål (ALLTID påkrevd).",
    "- `ingredientRefs`: linjene steget gjelder, hver med `recipeIngredientPosition` (IKKE ingrediens-id,",
    "  siden samme ingrediens kan stå på flere linjer). Oppgi `displayQuantity`+`displayUnit` sammen når",
    "  steget ber om en bestemt mengde (oppmåling/veiing).",
    "- `equipment`: utstyr steget krever.",
    "- `introducesContainers`: navngitte mellomlagringsbeholdere steget FYLLER, hver `{ id, label }`",
    "  (se R12). Tom for steg som ikke fyller noen beholder.",
    "- `usesContainerIds`: id-ene til beholderne steget HENTER FRA (se R12). Tom når steget ikke bruker",
    "  en tidligere fylt beholder.",
    "- `timer`: `{ durationSeconds, label, optional }` når fremgangsmåten oppgir hvor lenge",
    "  steget varer. Flere steg kan ha timer. Anslå ALDRI tiden: sier fremgangsmåten «til den er mør», bruk",
    "  `sensoryCue` og utelat `timer`. Tider og grader i `text` skal også stå i fremgangsmåten.",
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
    '- Tolkningen er en modell-vurdering: sett `confidence` og `status: "needs_review"` i konvolutten.',
    "",
    // Beskjeder fra redaksjonen (ADR 0160): admins veiledning fra forrige vurderingsrunde. Legges
    // rett før oppskriften så de leses i kontekst av den. Kun veiledning for tolkningen – aldri
    // kildefakta (tall hentes fortsatt deterministisk, prinsipp 9).
    ...(ctx.adminInstructions !== undefined && ctx.adminInstructions.length > 0
      ? [
          "## Beskjeder fra redaksjonen (FØLG DISSE)",
          "Oppskriften er vurdert manuelt, og redaksjonen har lagt igjen beskjeder til denne",
          "kjøringen. Følg dem så langt de er forenlige med reglene over (reglene går foran):",
          ...ctx.adminInstructions.map((instruction) => `- ${instruction}`),
          "",
        ]
      : []),
    `## Oppskrift: ${ctx.recipeTitle}`,
    "Ingredienser (posisjon i klammer):",
    ...ctx.ingredients.map(formatIngredient),
    "",
    ...(ctx.removedIngredients !== undefined && ctx.removedIngredients.length > 0
      ? [
          `Tatt ut av oppskriften: ${ctx.removedIngredients.join(", ")}. Fremgangsmåten under kan fortsatt`,
          "nevne dem. Utelat dem fra alle steg, og la resten av steget stå.",
          "",
        ]
      : []),
    "Fremgangsmåte (fritekst):",
    ...ctx.freeformSteps.map((step, index) => `  ${index + 1}. ${step}`),
  ].join("\n");
}
