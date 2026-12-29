import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

/** En ingredienslinje slik agenten skal referere den (på posisjon, ikke ingrediens-id). */
export interface GuidedStepIngredientContext {
  /** 0-basert posisjon i oppskriftens ingrediensliste (stabil linjereferanse). */
  position: number;
  /** Navnet leseren ser, med egenskapene ved varen og bruken: «kvernet kalvekjøtt», «rikelig med smør til steking». */
  name: string;
  /** Mengden kokken måler opp («250 g»). Utelates når kilden ikke oppgir noen, også når koden har regnet ut et anslag. */
  amount?: string;
  /** Tilleggsopplysninger fra linjen, f.eks. «finhakket». */
  details?: string;
  optional?: boolean;
}

export interface GuidedStepGenerationContext {
  recipeTitle: string;
  ingredients: GuidedStepIngredientContext[];
  /** Fritekst-fremgangsmåten fra oppskriften (ett steg per element). */
  freeformSteps: string[];
  /** Ingredienser som er tatt ut av oppskriften, men som fremgangsmåten fortsatt kan nevne. */
  removedIngredients?: string[];
  /** Teksten er skrevet og kontrollert (et stegutkast). Agenten legger bare til koblinger, utstyr og nedtellinger. */
  isTextFixed?: boolean;
  /**
   * Beskjeder fra redaksjonen (admin) fra forrige vurderingsrunde (ADR 0160), ferdig formatert som
   * «kontekst: beskjed»-linjer. Flettes inn som en egen, tydelig seksjon i prompten så agenten
   * faktisk tar hensyn til dem ved re-kjøring. Utelatt/tom ⇒ ingen seksjon (uendret prompt).
   */
  adminInstructions?: string[];
}

/** Formaterer én ingredienslinje for prompten. */
function formatIngredient(line: GuidedStepIngredientContext): string {
  const amount = line.amount ? `${line.amount} ` : "";
  const extra = [line.optional ? "valgfritt" : undefined, line.details].filter(Boolean).join("; ");
  return `  [${line.position}] ${amount}${line.name}${extra ? ` (${extra})` : ""}`;
}

/**
 * Spørsmålet enhver fremgangsmåte skal tåle. Stilles av agenten som skriver stegene, og av den som kontrollerer dem.
 */
export const HOME_COOK_QUESTION =
  "Ville en erfaren hjemmekokk som ønsker å lage denne retten så enkelt og effektivt som mulig, faktisk ha fulgt fremgangsmåten slik den er beskrevet?";

/** Hvordan teksten skrives. Trengs ikke når den er ferdig. */
const WRITING_RULES = [
  "## Arbeidsrekkefølge og steg",
  "- Skriv stegene i den rekkefølgen det er lurest å gjøre dem. Ikke lag en egen forberedelsesdel for dens egen del: i",
  "  en enkel oppskrift klargjøres hver ting der den trengs, eller rett før.",
  "- Klargjør på forhånd når det har en hensikt: når noe går så fort at man ikke rekker å hakke eller måle underveis",
  "  (wok, frityrsteking, karamell, en saus som må røres hele tiden), når ovnen eller en marinade trenger tid, eller når",
  "  flere deler skal bli ferdige samtidig.",
  "- La ventetid brukes: sett risen til koking mens sausen putrer. Sett på ovnen tidlig nok, men ikke lenge før den",
  "  trengs.",
  "- Ett steg er en naturlig arbeidsøkt på én til tre korte setninger. Slå sammen det som gjøres i ett, og del opp når",
  "  steget blir langt eller skifter hva man holder på med. Lag aldri et steg bare for å måle opp, finne frem eller",
  "  flytte noe.",
  "- «Finn frem»-steg skal IKKE være med. Koden lager dem av ingrediensene og utstyret på stegene.",
  "",
  "## Beholdere",
  "- Det vanlige er at en ingrediens går rett fra pakken, målebegeret eller skjærefjølen og i retten. Hakket løk trenger",
  "  ikke egen bolle, og brødsmuler skal ikke fra målebegeret til en bolle først.",
  "- Bruk en ekstra beholder når den gjør noe nyttig: tørt og vått skal blandes hver for seg, noe skal marineres,",
  "  bløtlegges eller vendes i, noe må tas av før rått kjøtt kommer i, mye skal i på en gang når det haster, eller rå og",
  "  ferdig mat må holdes atskilt.",
  "- Gjenbruk det som alt er i bruk når det er trygt og praktisk. Målet er samlet nytte, ikke færrest mulig boller.",
  "",
  "## Språk",
  "- Omtal maten, ikke det den ligger i: «Tilsett løken», «Rør inn brødsmulene», «Form farsen», «Stek kakene». Skriv",
  "  aldri «løkbollen» eller «innholdet i skålen»; svaret avvises hvis en beholder har navn etter maten.",
  "- Nevn en beholder når kokken trenger å vite det: «Bland alt i en stor bolle», «Hell sausen tilbake i kjelen».",
  "- Skriv kort, i imperativ, på naturlig norsk bokmål. Bruk navnene fra ingredienslisten, men bare så presist som",
  "  det trengs («løken», ikke «den finhakkede gule løken»).",
  "- Oppgi mengden i teksten bare når ingrediensen er delt mellom flere steg («halvparten av smøret», «1 ts av",
  "  blandingen»), eller når teksten ellers blir uklar.",
  "- En linje uten mengde i lista under skal ikke måles eller veies. Skriv det kilden mener: «Stek kakene i rikelig med",
  "  smør», «Smak til med salt og pepper».",
  "- Valgfrie ingredienser nevnes som valgfrie: «Finhakk løken og eventuelt hvitløken».",
  "- Ta med det i oppskriften som har betydning for resultatet: størrelsen på form og panne, hvor tykt noe skal skjæres,",
  "  plassering i ovnen, varme, tid og hvordan man ser at det er ferdig. Behold råd om trygg mat, som å vaske hendene",
  "  etter rå kylling.",
  "",
];

/** Nivået teksten skal ligge på. */
const WRITING_EXAMPLES = [
  "## Eksempler på nivået",
  "Enkel rett (kjøttkaker):",
  "  1. Finhakk løken og eventuelt hvitløken.",
  "  2. Bland kjøttet, egget, løken, eventuell hvitløk og brødsmulene med pepper, salt og persille i en stor bolle.",
  "  3. Form farsen til små, flate kaker, og legg dem på et fat.",
  "  4. Stek kakene i rikelig med smør i en varm stekepanne til de er gjennomstekt.",
  "Rett der klargjøring og beholdere har en hensikt (panert fisk):",
  "  1. Sett ovnen på 190 °C.",
  "  2. Bland hvetemel, salt og pepper i en vid form. Ha pankoen i en annen form og sitronsaften i en stor bolle.",
  "  3. Vend laksen først i melblandingen, så i sitronsaften og til slutt i pankoen. Bruk én hånd til det tørre og én til",
  "     det våte.",
  "",
];

/**
 * Versjonert prompt for å la en agent skrive fremgangsmåten som STRUKTURERTE steg (`RecipeStep[]`, ADR 0026). Bygger
 * KUN tekst – ingen API-kall. Reglene er vurderinger, ikke tvang: hvor mye som skal klargjøres på forhånd, avhenger av
 * retten (ADR 20261229-st09). «Finn frem»-stegene legger koden til (`completeGeneratedSteps`).
 */
export function guidedStepGenerationPrompt(ctx: GuidedStepGenerationContext): string {
  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.guidedStepGeneration})`,
    ...(ctx.isTextFixed
      ? [
          "Fremgangsmåten for oppskriften under er skrevet og kontrollert. Gjør den om til strukturerte steg uten å endre",
          "teksten: ett steg per tekst, i samme rekkefølge, og `text` gjengitt ordrett. Oppgaven er å sette `kind`,",
          "ingrediensene, utstyret og nedtellingene riktig. Utelat `sensoryCue`. Produser ETT JSON-objekt med formen",
          "beskrevet under «Utdata-form», der hvert element i `steps` validerer mot RecipeStep-skjemaet i",
          "@etisk-mat/domain.",
          "",
        ]
      : [
          "Skriv fremgangsmåten for oppskriften under slik en dyktig norsk kokebokforfatter ville gjort det, som",
          "strukturerte steg. Produser ETT JSON-objekt med formen beskrevet under «Utdata-form», der hvert element i",
          "`steps` validerer mot RecipeStep-skjemaet i @etisk-mat/domain.",
          "",
          "Målet er en oppskrift som er enkel, effektiv og lett å følge: minst mulig unødvendig arbeid, oppvask, utstyr og",
          "lesing, uten å miste presisjon, matsikkerhet eller noe kilden sier som har betydning for resultatet.",
          "",
        ]),
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "",
    ...(ctx.isTextFixed ? [] : WRITING_RULES),
    "## Utstyr",
    "- `equipment` på hvert steg er til den samlede utstyrsoversikten, som skal være komplett: også det som er",
    "  selvsagt av handlingen (kniv og skjærefjøl til hakking, dørslag når vannet helles av, måleskjeer til 1 ts).",
    "  Appen velger selv hva som er nyttig å vise ved steget.",
    "- Ta bare med det som faktisk brukes i steget. Kjøkkenvekt hører til bare når noe skal veies, aldri til fett man har",
    "  rett i pannen.",
    "- Selvsagt utstyr skrives ikke i `text`: ikke «hakk løken med kniv på skjærefjøl». Spesialutstyr og bestemte",
    "  størrelser nevnes når de betyr noe.",
    "- Bruk vanlige navn i ubestemt form, med antall og størrelse foran: «stor bolle», «2 stekebrett», «kjele». Bruk",
    "  samme ord som i teksten. Appen setter kategorien ut fra navnet.",
    "",
    "## Felt per steg (RecipeStep)",
    "- `id` (stabil), `order` (0-basert, fortløpende), `kind` (ett av: preheat, prep, measure, combine, cook, bake,",
    "  wait, rest, serve, note). `kind` sier hva steget er, og skal ikke styre rekkefølgen.",
    "- `text`: instruksjonen leseren følger (ALLTID påkrevd).",
    "- `ingredientRefs`: linjene steget bruker, hver med `recipeIngredientPosition` (ikke ingrediens-id). Hver linje skal",
    "  være med i minst ett steg. Oppgi `displayQuantity` og `displayUnit` sammen bare når steget bruker en del av mengden.",
    "- `equipment`: utstyret steget bruker.",
    "- `timer`: `{ durationSeconds, label, optional }` når fremgangsmåten oppgir hvor lenge steget varer. Ved et",
    "  intervall brukes den korteste tiden, og etiketten sier hele intervallet. Anslå ALDRI tiden. Tider og grader i `text`",
    "  skal også stå i fremgangsmåten.",
    "- `sensoryCue`: et tegn på at det er klart, bare når det sier noe `text` ikke alt sier. Vanligvis hører tegnet hjemme i",
    "  teksten («til løken er blank»), og da utelates feltet. Ikke finn på tegn, tider eller temperaturer kilden ikke har.",
    "- `dependsOn`: id-er til steg som må være ferdige først, når det ikke følger av rekkefølgen.",
    "- `introducesContainers` og `usesContainerIds` kan utelates. De er bare til systemet og påvirker aldri teksten.",
    "",
    ...(ctx.isTextFixed ? [] : WRITING_EXAMPLES),
    "## Utdata-form",
    "Returner ETT JSON-objekt (ikke en bar liste):",
    "{",
    '  "steps": [ /* RecipeStep, i rekkefølge */ ],',
    '  "confidence": 0.0,            // 0–1: agentens tiltro til tolkningen',
    '  "status": "needs_review"      // livssyklus; aldri "published" direkte',
    "}",
    "`confidence` og `status` hører til KONVOLUTTEN, ikke til det enkelte steget.",
    "",
    "## Før du svarer",
    ...(ctx.isTextFixed
      ? [
          "Kontroller at hver tekst er ordrett, at alt utstyret steget trenger er med, og at hver ingredienslinje er koblet",
          "til steget der den brukes.",
          "",
        ]
      : [
          `Les stegene som om du sto på kjøkkenet, og spør: «${HOME_COOK_QUESTION}» Er svaret nei, skriv om. Kontroller`,
          "samtidig at ingenting er diktet opp, og at ingen ingrediens og ingen opplysning som betyr noe, er falt ut.",
          "",
        ]),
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
    ...(!ctx.isTextFixed && ctx.removedIngredients?.length
      ? [
          `Tatt ut av oppskriften: ${ctx.removedIngredients.join(", ")}. Fremgangsmåten under kan fortsatt`,
          "nevne dem. Utelat dem fra alle steg, og la resten av steget stå.",
          "",
        ]
      : []),
    ctx.isTextFixed ? "Fremgangsmåte (ferdig tekst):" : "Fremgangsmåte (fritekst):",
    ...ctx.freeformSteps.map((step, index) => `  ${index + 1}. ${step}`),
  ].join("\n");
}
