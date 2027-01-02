# ADR 0101: Deterministiske tall + mengde-kryssjekk i importen

- Status: Akseptert
- Dato: 2026-06-21
- Relaterte: ADR 0052 (agentpipeline for oppskrifter), ADR 0055 (deterministisk provenance),
  ADR 0057 (deterministisk bevisinnsamling), ADR 0073/0074/0075/0084 (deterministiske bevislag),
  ADR 0006/0029 (enheter og omregning), ADR 0054 (uspesifiserte mengder)

## Kontekst

Importen drives av KI-agenter (ADR 0052/0053). LLM-er er ikke-deterministiske: samme input kan gi
litt ulik output, og i verste fall kan en modell finne på et tall (hallusinasjon). For en
kildebelagt plattform er det uakseptabelt for **numeriske fakta** – de skal være reproduserbare og
etterprøvbare.

Arkitekturen er allerede bygget rundt dette skillet, men prinsippet har vært implisitt og spredt
over flere ADR-er:

- **Tall = deterministisk kode.** Næring (Matvaretabellen-snapshot, ADR 0057/0073), miljø
  (Poore & Nemecek / AGRIBALYSE / DeDuCE-snapshots, ADR 0074), dyrevelferd (rubrikk, ADR 0075),
  masse/tetthet (ADR 0084/0083) og skåring (versjonerte formler) hentes/beregnes av ren kode mot
  versjonerte snapshots – aldri av modellen. Provenance settes også deterministisk (ADR 0055).
- **Tekst = LLM.** Ekstraksjon, standardisering, ingrediensparsing, semantisk dedup, kanonisering,
  forklaring og utstyrsagent tolker tekst, og all output valideres mot Zod-skjemaer før lagring.

### Den gjenstående gråsonen

Det finnes ett sted der en agent uunngåelig tar i et tall: når standardiseringssteget (ADR 0052
steg 5–6) leser en rå ingredienslinje som «2 dl fløte» og fyller `displayQuantity`/`displayUnit`
(og kanonisk mengde). Domeneskjemaet (`RecipeIngredient`, ADR 0006/0029) håndhever allerede at
`canonicalQuantity` stemmer med `displayQuantity × omregning`, men det fanger ikke at *avlesningen
av selve display-tallet* kan være feil (f.eks. «2» lest som «20», eller en mengde modellen fant på).

## Beslutning

### 1. Eksplisitt prinsipp

«Deterministiske tall» løftes til et ikke-forhandlelig prinsipp i `CLAUDE.md` (punkt 9): numeriske
fakta hentes alltid fra deterministisk kode mot versjonerte snapshots/kilder, aldri produsert av en
LLM. LLM brukes kun til tekst-tolkning.

### 2. Deterministisk mengde-kryssjekk (steg 5–6)

`packages/domain/src/quantityCrossCheck.ts` re-parser kildens ingredienslinjer med ren, testbar kode
og kryssjekker dem mot standardiseringsutkastet:

- `parseSourceMassOrVolume(line)` leser et **ledende tall** (heltall, desimal med komma/punktum,
  unicode-brøk «½», ascii-brøk «1/2», blandet tall «1 ½») fulgt av en **kjent masse-/volumenhet**
  (`g/gram/gr/hg/kg/mg`, `ml/cl/dl/l/liter`, `ts/tsp`, `ss/spsk/msk/tbsp`, + engelsk flertall) og
  returnerer en kanonisk mengde (g eller ml).
- `crossCheckIngredientQuantities(lines, ingredients)` gjør en **multiset-sjekk**: hver eksplisitt
  kildemengde må gjenfinnes som en kanonisk mengde i utkastet (tett toleranse; like mengder
  forbrukes én-til-én).

`runStandardizeStep` stopper kandidaten til review (`needs_review`/halt) når en kildemengde ikke
har samsvar – med en klar feilmelding som peker på linjen.

### 3. Bevisst konservativ (lav falsk-positiv-rate)

Kryssjekken **hopper over** og gjetter aldri på:

- tellinger og delenheter («2 gulrøtter», «2 fedd hvitløk» → `stk`/`countedUnit`, ADR 0099),
- densitetsavhengige/upresise enheter («1 cup», «4 oz»),
- intervaller («2–3 dl», «2 til 3 dl»),
- tvetydig gruppert tusenskille («1,000 g» / «1.000 ml» – engelsk tusen eller desimal? Et
  separatorledd på nøyaktig tre siffer er nettopp dette tilfellet, og hoppes over så en korrekt
  standardisering til 1000 ikke feilaktig stoppes),
- linjer uten ledende tall («salt etter behov», «Saft av 1 sitron») og uspesifiserte mengder
  (ADR 0054).

Slik gir normal restrukturering (oversettelse, enhetsnormalisering, seksjonsinndeling, sammenslåing
av tellinger) ingen falske treff – bare et utvetydig avlest masse-/volumtall uten samsvar flagges.

### 4. Tapte kildemengder (tillegg 2026-12-26, #609)

Kryssjekken over sier ingenting om cups, oz og antall. Falafel viste hvorfor det ikke holder: «½ cup
vegetable oil … for frying» ble til en linje uten mengde. Regelen i `packages/domain/src/sourceQuantity.ts`
dekker alle mål:

- `statesQuantity(line)` leser bare **om** kildelinjen oppgir en mengde (mål, antall, brøk, intervall,
  tallord), ikke hvor stor den er. «Salt etter smak», «1 pinch», «½ inch thick», «2 % milk» og
  forholdstall («¾ the weight of the tomato», egen regel i ADR 0184 pkt. 9) teller ikke.
- Hver oppskriftslinje har `sourceLines`: kildelinjene den bygger på, ordrett. Standardiseringen
  (fra `recipe-standardization@0.8.0`) oppgir dem, og koden sjekker at de står i uthentingen. Vi valgte en
  kontrollert kobling fremfor å gjette på rekkefølge og ord på tvers av språk: gjetting ville tatt feil når
  linjer er fjernet, lagt til eller fått en mengde senere. Eksisterende oppskrifter er koblet én gang for
  hånd.
- **Standardisering:** kandidaten stoppes når en kildelinje med mengde mangler (`missing`), står uten
  mengde (`lost`), eller en kobling ikke finnes i kilden (`unknown`). Meldingen sier hva som skal rettes,
  så agenten kan svare på nytt. En kildelinje uten mengde kan utelates.
- **Vurdering:** en slik linje gir et blokkerende `ill_defined_quantity` med kildelinjen i forklaringen.
  Den kan ikke godtas uten mengde (`accept_unspecified`), verken i agent-API-et eller kjøringen, og
  frityropptak og standardporsjon brukes ikke. Kildens mengde kan settes direkte: `quantityFoundInText`
  godtar en riktig omregning av cups, oz, lb og lignende (3 % slingring, fordi en cup er 237–250 ml).

- **Samme skrivemåter overalt:** enheter, brøker, engelske og norske tallord («two eggs», «saft av en halv
  sitron», «a dozen») og intervaller («2 or 3 cups») står ett sted, `quantityNotation.ts`. En mengde som
  oppdages, kan derfor også leses når den skal rettes. Intervaller har egen regel i punkt 5.

Begrensninger:

- Koden ser at en mengde er oppgitt og beholdt, ikke at en omregnet cup er riktig. Den sjekken gjelder bare
  når en agent retter en tapt mengde.
- En artikkel rett foran varen («en løk», «juice of a lemon») og ubestemte antall («et par egg», «a few
  leaves») regnes ikke som en mengde. Artikkelen kan ikke skilles fra «en god olivenolje» uten å tolke
  varen. «Én løk» og «en halv løk» oppdages.

### 5. Mengder oppgitt som intervall (tillegg 2026-12-26, #616)

Repo-eier avgjorde 26.12.2026 at når kilden oppgir en mengde som et intervall, regner vi med **høyeste
verdi**: «2–3 skiver brød» er 3 skiver. Midten ble vurdert og valgt bort. Valget undervurderer aldri
belastningen, men gir for høy energi, klima og pris, så retter med intervall kommer dårligere ut enn andre.

- **Én regel:** `sourceQuantityRange` (`packages/domain/src/quantityRange.ts`) leser intervallet, og koden
  velger verdien, aldri modellen. Den gjelder alle mål: skjeer, stykk, deler og pakninger («1 can
  (14–16 oz)» er 454 g). Oppgir kilden flere mål for intervallet, brukes det metriske («¼–½ cup (50–100 ml)»
  er 100 ml).
- **Ikke et mengdeintervall:** to ulike varer («1 egg or 2 egg whites»). En eksakt mengde går foran («3 ea. (243–456 g)» er 3 stk). Alder, tid,
  temperatur, mål på biter («2–3 day-old», «2–3 inch piece») og andeler («½–¾ av tomatens vekt») følger
  reglene de hadde fra før. Åpne grenser («opptil 3») og antall porsjoner er ikke dekket.
- **Standardisering:** kandidaten stoppes når linjen har en annen verdi, og meldingen oppgir den riktige.
  Kryssjekken i punkt 1 krever også høyeste verdi.
- **Vurdering, agent-API og kjøring:** en annen verdi gir et blokkerende `ill_defined_quantity`.
  `set_quantity` godtar bare høyeste verdi.
- **Visning:** leseren ser hele intervallet, og begge ender skaleres med porsjonene. `displayQuantity` er
  alltid høyeste verdi, og den nedre lagres avrundet i `displayQuantityMin`, som koden setter fra
  kildelinjen (`withSourceRange`). Under ingredienslista står det at næring, miljø og pris er regnet med høyeste verdi.

**Vekten av et stykke som intervall (tillegg 2.1.2027, #1124):** «1 (6–8 oz / 170–225 g) steak» er 1 stk på 225 g, og
«1 ea. (1.3–1.8 kg) chicken» er 1 stk på 1800 g. Koden setter vekten (`withWeightsFromSourceRange`) både når oppskriften
leses inn og når den skåres, og den går foran stykkvekten til ingrediensen. Om den er med bein, avgjøres som for andre
vekter. Er det flere stykker, må det være klart at vekten gjelder hvert av dem («4 (6–8 oz) fillets», «6–8 oz each»). «3
ea. (243–456 g)» kan være vekten av alle tre, så der er det fortsatt 3 stk med ingrediensens egen vekt. Mangler den, kan
`set_quantity` sette 456 g.

En linje som bygger på flere kildelinjer, er en sum og kontrolleres ikke. Det samme gjelder når kilden
oppgir både et intervall og en tilleggsmengde («1–2 tbsp, plus 1 tbsp»).

## Konsekvenser

- **Positivt:** Hallusinasjon/feilavlesning av masse-/volummengder fanges deterministisk før import,
  uten å stole på modellen. Prinsippet er nå eksplisitt og lett å håndheve i review.
- **Begrensning:** Tellinger og `cup`/`oz`-baserte kilder dekkes ikke (krever standardvekt/tetthet
  som ikke finnes på dette laget). Display-tallet leses fortsatt av modellen; kryssjekken er et
  deterministisk *forsvar*, ikke en erstatning. Tetthetsbasert volum→masse er fortsatt bevisst utenfor
  steget (ADR 0006).
- **Ikke et nytt språk:** Determinisme kommer av at koden følger faste regler, ikke av språkvalg.
  Re-parseren er TypeScript i `packages/domain` (samme som resten av domenelogikken). De eksisterende
  engangs-Python-scriptene (`packages/impact|density/scripts/`) brukes kun til å pakke ut rå
  kildefiler til committede snapshots, ikke i runtime.

## Tillegg 2026-12-29: linjer med både volum og vekt ([#978](https://github.com/peohol/etisk-mat/issues/978))

Kontrollen leste bare det første målet i linjen. «4 ss misopaste (70 g)» ble derfor lest som 60 ml, og 70 g ble avvist,
selv om standardiseringen er bedt om å bruke gramtallet når kilden oppgir det. Nå godtas volumet eller vekten når
kilden oppgir begge: vekten må stå rett etter volumet («1 dl/60 g mel») eller i en parentes som bare gir mengden.
«(35 g fett)» er ikke varens vekt. Et tall som ikke står i linjen, avvises som før. Hver mengde i utkastet dekker
fortsatt bare én kildelinje, og linjene fordeles samlet, så rekkefølgen ikke avgjør resultatet.
