import {
  COOKING_GOAL,
  FIRST_TIME_QUESTION,
  HOME_COOK_QUESTION,
  KITCHEN_WALKTHROUGH,
} from "./practicalCooking";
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
  /** Kontrollen fant at de forrige stegene var tungvinte å følge. Agenten skriver dem på nytt, én gang. */
  revision?: { previousSteps: readonly string[]; findings: readonly string[] };
}

/** Formaterer én ingredienslinje for prompten. */
function formatIngredient(line: GuidedStepIngredientContext): string {
  const amount = line.amount ? `${line.amount} ` : "";
  const extra = [line.optional ? "valgfritt" : undefined, line.details].filter(Boolean).join("; ");
  return `  [${line.position}] ${amount}${line.name}${extra ? ` (${extra})` : ""}`;
}

/** Hvordan teksten skrives. Trengs ikke når den er ferdig. */
const WRITING_RULES = [
  "## Planlegg hele arbeidsflyten først",
  "Finn ut dette før du formulerer noe steg:",
  "- Hvilke deler av tilberedningen krever oppmerksomhet hele tiden (steking, wok, en saus som røres), og hvilke passer",
  "  seg selv (småkoking under lokk, ovn, heving, marinering)?",
  "- Hva må være kuttet, åpnet, skylt, avrent, blandet eller målt opp før hver av dem begynner?",
  "- Når går hver ingrediens i retten, og hvor er den til da?",
  "- Hvilket tilbehør skal lages, hvor lang tid tar det, og når må det settes i gang for å bli ferdig samtidig?",
  "",
  "## Klargjøring",
  "- Når en tidskritisk del begynner, skal alt den trenger, være klart: grønnsaker vasket og kuttet, bokser åpnet,",
  "  belgfrukter skylt og avrent, kraft og saus blandet, og væske målt opp når den skal i midt i stekingen. Følger flere",
  "  slike deler etter hverandre uten en rolig pause, klargjøres det for alle før den første.",
  "- En lang, rolig ventetid er god tid til å gjøre noe annet: lag salaten mens gryten småkoker i 45 minutter. Noen få",
  "  minutter mellom to tilsetninger er ikke det.",
  "- Trenger ikke retten klargjøring på forhånd, skal den ikke ha det. Haster ingenting, klargjøres hver ting når den",
  "  trengs. Salt, krydder og olje kan gå rett fra pakken og trenger ingen egen oppmåling i skåler.",
  "- Finn ut hvor tidlig ovn og kokevann må settes på for å være klare når de trengs.",
  "",
  "## Beholdere",
  "- En ingrediens legges i en beholder når det gjør arbeidet lettere: den skal vente mens andre ting kuttes, fjølen",
  "  trengs igjen eller er full, det er mange små biter, noe skal raskt over i en varm panne, tørt og vått blandes hver",
  "  for seg, eller rå og ferdig mat må holdes atskilt.",
  "- Det som skal i samtidig, legges sammen i én beholder. Det som skal i til ulik tid, holdes atskilt, og teksten sier",
  "  hvordan: «Ha begge deler i en bolle», «Hold løken og paprikaen for seg».",
  "- Bruk det som alt er i bruk: kikertene kan stå i dørslaget, væsken i målebegeret, og det første som skal i, kan gå",
  "  rett i den kalde gryten, pannen eller blenderen. Pass på at redskapet ikke trengs til noe annet imens, som et",
  "  dørslag når pastaen skal siles.",
  "- Skal en ingrediens rett i retten etter at den er kuttet, trenger den ingen beholder. At fjølen er ledig etter den",
  "  siste ingrediensen, er likevel ikke grunn nok til å la maten ligge der gjennom hele stekingen.",
  "- Planlegg gjerne slik at fjøl og kniv er ferdig brukt før varmen settes på, men skriv ikke egne instrukser om å rydde",
  "  eller vaske opp. Å vaske hender og redskap etter rått kjøtt er trygg mat og skal med.",
  "",
  "## Steg",
  "- Ett steg har ett naturlig arbeidsmål. Leseren skal kunne lese det én gang på mobilen, legge den fra seg, gjøre",
  "  arbeidet og gå videre uten å huske noe fra teksten. Vanligvis er det én til tre korte setninger.",
  "- Del opp når steget skifter arbeidsmål eller starter en ny prosess, og når kokken må stå og vente midt i det. Slå",
  "  sammen handlinger som hører til samme bevegelse. Lag aldri et steg bare for å flytte noe.",
  "- «Finn frem»-steg skal IKKE være med. Koden lager dem av ingrediensene og utstyret på stegene.",
  "",
  "## Tilbehør og deler som går samtidig",
  "- Ris, pasta, poteter, saus og annet som lages ved siden av, er egne prosesser. Gjør dem klare i klargjøringen, og gi",
  "  oppstarten et eget steg der den hører hjemme i tid. Skriv aldri bare «kok risen imens» til slutt i et annet steg.",
  "- Regn med oppkok, koketid og hvile. Start det som tar lengst tid, først, og legg oppstarten til et øyeblikk der",
  "  ingenting annet krever oppmerksomhet. To ting som begge må passes, skal ikke gå samtidig.",
  "- Oppgir kilden ikke tid eller mengde vann (typen ris eller pasta er ukjent), skal du ikke finne på det. La kokken gjøre",
  "  det klart etter pakken og sjekke koketiden der i klargjøringen, og si i oppstartssteget hvor lang tid som er igjen av",
  "  resten, og hva man gjør hvis tilbehøret trenger lengre tid (sette det på før stekingen, eller la retten stå varm",
  "  under lokk). Summen av kildens egne tider kan brukes når setningen",
  "  sier det: «Gryten trenger 18–22 minutter til sammen».",
  "",
  "## Språk",
  "- Omtal maten, ikke det den ligger i: «Tilsett løken», «Rør inn brødsmulene», «Form farsen», «Stek kakene». Skriv",
  "  aldri «løkbollen» eller «innholdet i skålen»; svaret avvises hvis en beholder har navn etter maten.",
  "- Nevn en beholder når kokken trenger å vite det: «Bland alt i en stor bolle», «Hell sausen tilbake i kjelen».",
  "- Skriv kort, i imperativ, på naturlig norsk bokmål. Bruk navnene fra ingredienslisten, men bare så presist som",
  "  det trengs («løken», ikke «den finhakkede gule løken»).",
  "- Oppgi mengden i teksten bare når ingrediensen er delt mellom flere steg («halvparten av smøret», «1 ts av",
  "  blandingen»), eller når teksten ellers blir uklar.",
  "- Leseren velger antall porsjoner, og appen regner om mengdene i teksten. Skriv derfor en mengde med enhet («1,5 liter",
  "  vann», «2 ss kokevann»), og en størrelse sammen med det den gjelder («en form på 2 liter», «boller på 1 ss»). Et tall",
  "  der det er uklart om det følger porsjonene («de 3 siste»), avvises.",
  "- En linje uten mengde i lista under skal ikke måles eller veies med et tall. Skriv det kilden mener: «Stek kakene i",
  "  rikelig med smør», «Smak til med salt og pepper», eller «Mål opp ris og vann etter anvisningen på pakken».",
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
  "Panne med tilsetninger til ulik tid og tilbehør (kylling med sopp, spinat og bulgur):",
  "  1. Finhakk sjalottløken og hvitløken, og ha dem i en bolle.",
  "  2. Skjær soppen i skiver, og ha den i en annen bolle. Skyll spinaten, og la den renne av i et dørslag.",
  "  3. Mål opp bulgur og vann etter anvisningen på pakken, og ha vannet i en kjele. Sjekk hvor lang koketid bulguren",
  "     trenger.",
  "  4. Skjær kyllingen i strimler. Vask hendene, kniven og fjølen.",
  "  5. Stek kyllingen i olje på middels høy varme til den er gyllen.",
  "  6. Tilsett sjalottløken og hvitløken, og stek i 2 minutter.",
  "  7. Tilsett soppen, og stek til den er myk.",
  "  8. Rør inn tomatene og timianen. Legg på lokk, og la det småkoke i 15 minutter.",
  "  9. Kok bulguren som det står på pakken. Kyllingen har 15 minutter igjen. Er den ferdig først, tar du pannen av varmen",
  "     og lar lokket ligge på.",
  "  10. Vend inn spinaten til den faller sammen, og server med bulguren.",
  "Gryte som passer seg selv, og en salat ved siden av:",
  "  1. Brun kjøttet i smør i en stor gryte. Tilsett vann, laurbær og salt, og la det småkoke under lokk i 2 timer.",
  "  2. Skrell og skjær rotgrønnsakene i biter mens gryten koker.",
  "",
];

/**
 * Versjonert prompt for å la en agent skrive fremgangsmåten som STRUKTURERTE steg (`RecipeStep[]`, ADR 0026). Bygger
 * KUN tekst – ingen API-kall. Reglene er vurderinger, ikke tvang: hvor mye som skal klargjøres på forhånd, avhenger av
 * retten (ADR 20261229-st09 og ADR 20261231-h4rj). «Finn frem»-stegene legger koden til (`completeGeneratedSteps`).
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
          ...COOKING_GOAL,
          "Presisjon, trygg mat og det kilden sier som har betydning for resultatet, skal alltid være med.",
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
    "  samme ord som i teksten. Appen setter kategorien ut fra navnet, og teller selv hvor mange boller teksten tar i bruk.",
    "",
    "## Felt per steg (RecipeStep)",
    "- `id` (stabil), `order` (0-basert, fortløpende), `kind` (ett av: preheat, prep, measure, combine, cook, bake,",
    "  wait, rest, serve, note). `kind` sier hva steget er, og skal ikke styre rekkefølgen.",
    "- `text`: instruksjonen leseren følger (ALLTID påkrevd).",
    "- `ingredientRefs`: linjene steget bruker, hver med `recipeIngredientPosition` (ikke ingrediens-id). Hver linje skal",
    "  være med i minst ett steg. Oppgi `displayQuantity` og `displayUnit` sammen bare når steget bruker en del av mengden.",
    "- `equipment`: utstyret steget bruker.",
    "- `timer`: `{ durationSeconds, label, optional }` når fremgangsmåten oppgir hvor lenge steget varer. Ved et",
    "  intervall brukes den korteste tiden, og etiketten sier hele intervallet. Anslå ALDRI tiden, og bruk aldri en sum av",
    "  flere steg. Tider og grader i `text` skal også stå i fremgangsmåten.",
    "- `sensoryCue`: et tegn på at det er klart, bare når det sier noe `text` ikke alt sier. Vanligvis hører tegnet hjemme i",
    "  teksten («til løken er blank»), og da utelates feltet. Ikke finn på tegn, tider eller temperaturer kilden ikke har.",
    "- `dependsOn` og `flow`: se «Rekkefølge og ventetid».",
    "- `introducesContainers` og `usesContainerIds` kan utelates. De er bare til systemet og påvirker aldri teksten.",
    "",
    "## Rekkefølge og ventetid",
    "Appen bruker dette til å si om neste steg må vente, og til å foreslå noe som kan gjøres imens. Leseren ser det ikke,",
    "og det endrer aldri teksten eller rekkefølgen. Alle steg skal ha begge feltene.",
    "- `dependsOn`: id-ene til de tidligere stegene som må være HELT ferdige, også ventetiden, før dette kan begynne: maten",
    "  må være klar, eller kjelen, ovnen, bollen eller dørslaget må være ledig. Ta med alt som er nødvendig, og ikke noe",
    "  bare fordi det står før. «Den samme kjelen» og «resten av blandingen» viser alltid til et steg det må vente på. Skal noe skje MENS gryten småkoker, står gryten ikke i `dependsOn`.",
    "  Starter steget noe kokken ikke kan forlate, som en hvit saus, venter det også på det som må tas av varmen underveis. Alle steg unntatt det",
    "  siste må trengs av et senere steg, for alt skal ende på tallerkenen.",
    "- `flow.activeMinutes`: `{ low, high }` i hele minutter, minst 1, for en uøvd kokk som ikke har det travelt. Passer",
    "  maten seg selv etterpå, teller bare arbeidet før ventetiden. Ellers er hele steketiden med.",
    "- `flow.unattended`: «Kan kokken stå ved benken i fem minutter uten å røre eller se til maten?» Ovn, heving, marinering",
    "  og rolig småkoking er vanligvis ja, også uten lokk. Steking i panne, frityr og «rør ofte» er nei. Er du i tvil, er",
    "  svaret false.",
    "- `flow.flexible`: true når steget kan gjøres TIDLIGERE enn der det står, så snart det som står i `dependsOn`, er ferdig.",
    "  Det må tåle å bli avbrutt når nedtellingen ringer, maten må tåle å stå, og det må ikke ta benken, fjølen eller en bolle",
    "  fra det som står imellom. Det gjelder rolig klargjøring og kalde deler. Aldri forvarming, koking, steking, servering,",
    "  rått kjøtt, rå fisk eller salat med dressing. Er du i tvil, er svaret false.",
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
          ...KITCHEN_WALKTHROUGH,
          `Spør til slutt: «${HOME_COOK_QUESTION}» og «${FIRST_TIME_QUESTION}» Er svaret nei, skriv om. Kontroller samtidig at`,
          "ingenting er diktet opp, og at ingen ingrediens og ingen opplysning som betyr noe, er falt ut.",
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
    ...(!ctx.isTextFixed && ctx.revision
      ? [
          "## Forrige forsøk",
          "Den uavhengige kontrollen mente at disse stegene var tungvinte å følge:",
          ...ctx.revision.previousSteps.map((text, index) => `  ${index + 1}. ${text}`),
          "Den fant dette:",
          ...ctx.revision.findings.map((finding) => `- ${finding}`),
          "Planlegg arbeidsflyten på nytt, og rett årsaken, ikke bare ordlyden. Behold det som var bra. Er et funn feil,",
          "følger du reglene over i stedet.",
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
