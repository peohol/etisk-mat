# Produktnotat: Veiledet matlagingsmodus («presentasjonsmodus»)

- Status: Idé / ikke implementert (registrert for senere)
- Foreslått av: repo-eier (2026-06-09)
- Relatert: `docs/product/natural-and-count-quantities.md`, ADR 0004 (pipeline-provenance),
  prinsippene i `CLAUDE.md` (validering, versjonering, confidence, provenance)

> **Oppdatert 29.12.2026 ([ADR 20261229-st09](../adr/20261229-st09-fremgangsmate-utstyr-og-ingredienslinjer-etter-praktisk-nytt.md)):**
> modusen er i drift. Kravene under om å klargjøre alt på forhånd, merke småskåler og ha fire faste seksjoner er
> erstattet av situasjonsvurderinger. Notatet står igjen som bakgrunn.

> **Oppdatert 31.12.2026 ([ADR 20261231-h4rj](../adr/20261231-h4rj-rolig-og-forutsigbar-arbeidsflyt-i-fremgangsmaten.md)):**
> det en tidskritisk del trenger, er klart før den begynner, og tilbehør har eget oppstartssteg. Flere timere kan gå
> samtidig. De vises på alle steg, et trykk går til steget, og de overlever at siden lastes på nytt. På steg der koketiden
> står på pakken, setter kokken en egen timer.
>
> **Mulig videreutvikling, ikke bygget:** brukeren oppgir koketiden på sin egen ris eller pasta, og modusen flytter
> oppstarten så alt blir ferdig samtidig. Det krever at hvert steg vet hvilken prosess det hører til, og hvor lang
> tid som er igjen av hovedretten. Til da sier teksten når tilbehøret settes på, og hva man gjør når det trenger lengre tid.

> **Oppdatert 01.01.2027 ([ADR 20270101-6wx4](../adr/20270101-6wx4-rekkefolge-oppmerksomhet-og-ventetid-i-stegene.md)):**
> stegene kan si hva de må vente på, hva som passer seg selv, og hva som kan gjøres tidligere. Forslag om oppvask og annet fyll under
> (forbedring 3) er valgt bort: det er helt greit å ta en pause.

## Mål

Brukeren skal kunne se en oppskrift i sin helhet **eller** starte en interaktiv, fortløpende
veiledning – en «play»-knapp som tar deg inn i en rolig, ryddig matlagingsopplevelse, ett steg om
gangen, med mulighet for timere. Hensikten er å fjerne stress og feilkilder: man klargjør alt på
forhånd (mise en place) og blir ikke tatt på senga av at noe må kuttes mens noe annet allerede steker.

## Brukerens beskrivelse (referanse)

Sekvensen starter typisk med klargjøring og bygger seg opp:

1. «Sett ovnen på 225 °C varmluft.» (settes tidlig nok til å være klar i tide)
2. «Finn frem følgende ingredienser: …» (alt som trengs, med mengder)
3. «Finn frem følgende utstyr: …» (kjeler, panner, boller – inkl. målebeger, kjøkkenvekt og
   mellomlagringsbeholdere man kommer til å trenge)
4. «Legg følgende krydder i en egen liten skål: …» (forhåndsmiksing)
5. «Hakk løken og legg i en skål.»
6. «Mål opp 200 ml vann.» / «Vei opp 150 g mel i en bolle.»
7. «Stek løken på middels varme i 3 minutter.» – med tilbud om å starte en timer
8. «Sett formen i ovnen i 40 minutter.» – med tilbud om å starte en timer

Krav: **flere timere kan kjøre parallelt**. Agentene som lager oppskriften må forstå oppskriften og
**foreslå hvilke steg som skal være med**, og i hvilken rekkefølge.

## Datamodell-implikasjoner (viktig å avklare tidlig)

I dag er `Recipe.steps` en `string[]` (fri tekst). Veiledet modus krever **strukturerte steg**. Dette
bør modelleres i `packages/domain` før vi får mye fritekst-innhold som må migreres. Skisse til et
framtidig `RecipeStep`-skjema (navn/feltvalg avgjøres i en egen ADR ved implementering):

- `kind`: `preheat` | `gather_ingredients` | `gather_equipment` | `prep` | `combine` | `cook` |
  `wait` | `bake` | `rest` | `serve` | `note`
- `text`: brukerrettet instruksjon på norsk bokmål (alltid påkrevd – fallback for visning).
- `ingredientRefs`: referanser til `RecipeIngredient` (id + mengde) steget gjelder, slik at mengder
  kan skaleres og enheter vises naturlig (se notat om stk/naturlige enheter).
- `equipment`: liste over utstyr steget krever (utledet, se under).
- `timer`: valgfri `{ durationSeconds, label, optional: true }`. Flere steg kan ha timer; UI kjører
  dem parallelt.
- `dependsOn`: valgfrie steg-id-er steget forutsetter (lar oss modellere rekkefølge/parallellitet som
  en liten DAG i stedet for en flat liste).
- `sensoryCue`: valgfri «til løken er blank»/«til kjernetemp 75 °C» – ofte bedre enn ren tid.

Den fulle oppskriften (dagens visning) kan utledes fra de strukturerte stegene, så vi beholder én
kilde til sannhet.

## Agentens rolle (provenance og review)

Stegene er **agent-utledet** fra råoppskriften. Det betyr at de skal følge plattformens prinsipper:

- Produseres som validert JSON mot `RecipeStep`-skjemaet (ADR-styrt).
- Bære **confidence** og knyttes til en `ProvenanceRun`/`AgentStep` (ADR 0004), siden tolkningen av
  «hvilke steg som trengs» er en modell-vurdering, ikke en kilde-fakta.
- Gå gjennom livssyklusen `draft` → `needs_review` → `published`. En foreslått stegsekvens er
  `needs_review` til et menneske (eller en strengere kontroll) har godkjent den. Vi publiserer ikke
  en automatisk generert matlagingsflyt ukritisk.

## Foreslåtte forbedringer (utover grunnидéen)

1. **Mise en place-gruppering automatisk:** samle alle klargjøringssteg (kutting, oppmåling,
   krydderblanding i merkede småskåler) FØR første varmesteg, utledet fra når hver ingrediens trengs.
2. **Utstyrsutledning:** agenten utleder nødvendig utstyr fra stegene (panne, bolle, målebeger, vekt,
   ovn, stavmikser) – inkludert antall mellomlagringsbeholdere («3 småskåler til krydder, 1 mellomstor
   bolle til løk»), så benken er klar.
3. **Fyll dødtid under lange timere:** når et langt steg kjører («formen i ovnen 40 min»), foreslå
   nyttige ting i mellomtiden («dekk bordet», «vask opp utstyret du er ferdig med», «forbered garnityr»).
4. **Merkede, parallelle timere:** hver timer har en etikett («Løk – steking», «Form i ovnen»), tydelig
   lyd/visuell varsling, og en alltid-synlig stripe som viser alle som kjører. Pause/forleng/avvis.
5. **Hands-free og skjerm våken:** stor tekst, opplesing (TTS) og evt. enkle stemmekommandoer
   («neste», «start timer») – hendene er ofte skitne/opptatte. Hold skjermen våken (wake lock).
6. **Avkryssing og gjenopptak:** marker fullførte steg; et uhell/feiltrykk skal ikke miste plassen
   (lagre framdrift lokalt). «Forrige»/«neste».
7. **Porsjonsskalering i sanntid:** endrer brukeren antall porsjoner, skaleres alle mengder og
   oppmålings-/veieinstruksjoner automatisk.
8. **Naturlige enheter i veiledningen:** for telte ingredienser si «3 egg», ikke «180 g egg»; vis
   vekt/volum bare der det faktisk er den praktiske måten å måle på (mel, vann). Se eget notat.
9. **Forhåndssjekk før «play»:** vis hele ingrediens- og utstyrslista først, så brukeren bekrefter at
   alt finnes, og slå på ovnen som steg 0 slik at den er varm i tide.
10. **Ett fokus per skjerm:** unngå å overvelde – én tydelig handling om gangen, med oppskriften
    tilgjengelig som «se hele» ved behov.

## Mulig fasing (ikke en forpliktelse)

1. Domene: `RecipeStep`-skjema + ADR. Behold fritekst-`steps` som fallback under overgang.
2. Agent/prompt: versjonert prompt som utleder strukturerte steg + mise en place + utstyr, med
   confidence og review-status.
3. UI: presentasjonsmodus (ett steg om gangen), parallelle timere, avkryssing, skjerm-våken.
4. Forbedringer: TTS/stemme, dødtid-forslag, porsjonsskalering, sensoriske signaler.

## Oppskriftsstruktur: fire seksjoner (repo-eiers tilbakemelding 2026-06-09)

Repo-eier ønsker at oppskrifter (og dermed veiledningen) struktureres i **fire seksjoner**, i denne
rekkefølgen:

1. **Ingredienser** – hva som skal finnes frem.
2. **Utstyr** – hva man trenger (utledes av agenten; se forbedring 2). Brukeren kan **skjule** denne
   for en mer tradisjonell oppskriftsvisning.
3. **Forberedelser** – en punktliste over hvordan hver ingrediens skal prosesseres/klargjøres FØR selve
   tilberedingen (mise en place: hakke, rive, måle opp, blande krydder i småskåler). Kan også **skjules**.
4. **Tilbereding** – selve matlagingen med de allerede klargjorte ingrediensene.

I veiledet modus blir flyten dermed: **finn frem matvarer → finn frem utstyr → klargjør ingrediensene
(forberedelser) → tilbered retten.**

### Kategoriserte avkryssingslister for «finn frem»

«Ingredienser»- og «Utstyr»-stegene skal vises som **avkryssingslister**:

- Brukeren krysser av én og én; avkrysset rad blir **delvis gjennomsiktig** så det er tydelig hva som
  gjenstår.
- Elementene **grupperes etter kategori** (alle kryddere sammen, alle grønnsaker sammen, alle oljer/
  sauser sammen osv.) – de ligger gjerne samme sted på kjøkkenet, så man slipper å løpe frem og tilbake.

### Avhengighet av agenten

- **Utstyr** finnes ikke i datamodellen ennå og må **utledes av agenten** (egen, senere fase). Når det
  finnes, listes utstyret med samme avkryssings-/kategorimønster.
- **Pålitelig deling i Forberedelser vs. Tilbereding** krever at agenten forstår oppskriften (hvilke steg
  som er klargjøring vs. varmebehandling). Den deterministiske `buildGuidedSteps` klassifiserer `kind`
  heuristisk, men skal IKKE omrokere fritekst-steg på egen hånd (risiko for feil rekkefølge) – ekte
  prep/tilbered-separasjon er en agent-oppgave.

### Implementert så langt

- Kategorisert avkryssingsliste for «Finn frem»-steget (ingredienser) i presentasjonsmodus. Resten
  (utstyr-seksjon, forberedelser/tilbered-separasjon, skjul/vis-seksjoner) avhenger av agent-generering
  og en utvidet `Recipe`/`RecipeStep`-modell.

### Utstyr i kategorier (#613, ADR 20261226-yheh)

Utstyret vises i faste kategorier med ikon, likt på oppskriftssiden og i matlagingsmodusen. I matlagingsmodusen
krysses det av, og oversikten kan skjules og vises; valget huskes på enheten. Hvert steg viser bare sitt eget
utstyr, og beholderne står bare i «Ha klart i»/«Hent fra».

### Skjul/vis forberedelsene (#613)

Har oppskriften en egen del med forberedelser (samme regel som på oppskriftssiden, `preparationSpan` i
`packages/domain`), kan de skjules og vises i matlagingsmodusen. Valget huskes på enheten, som for utstyret.
Skjulte forberedelser blir ett stopp i veiledningen. Ingen av stegene regnes som fullført, timere som går, fortsetter,
og det som må settes i gang i tide (ovnen, bløtlegging), nevnes fortsatt der. Åpner man en timer som hører til et
skjult steg, vises steget, uten at valget endres.

### Timerne (#1059)

Flere timere går samtidig, hver med navnet på det den gjelder, og stripen nederst viser alle uansett hvilket steg som er
åpent. Et trykk på en timer gir pause, kortere eller lengre tid, avslutning og veien til steget. Når en timer er ferdig,
ringer den hvert fjerde sekund i høyst ett minutt, vibrerer der telefonen kan det, skifter farge og står til kokken
svarer. Tittelen på fanen sier også fra. Var kokken borte, står det hvor lenge siden den ble ferdig.

Nettleseren setter grenser som ikke kan bygges bort:

- **Låst skjerm eller en annen app:** siden sover, og timeren kan ikke ringe. Tiden regnes fra klokkeslettet, så den er
  riktig med en gang siden vises igjen, og det ringer da. Dette står ved timeren («Den ringer bare når denne siden er
  åpen og skjermen er på»).
- **Skjermen holdes våken** mens veiledningen er åpen, og låsen hentes på nytt når kokken kommer tilbake. Den kan
  utebli i strømsparing, og det er meldt om feil når siden er lagt på hjemskjermen på iPhone.
- **En annen fane på en datamaskin:** nettleseren sinker klokken, så det kan ringe opptil et minutt for sent.
- **Lyden** åpnes når kokken starter en timer. Lastes siden på nytt, trengs ett trykk først. iPhone er stille på lydløs;
  siden ber om å få ringe likevel, men det er ikke prøvd på en ekte telefon. iPhone vibrerer ikke fra nettsider.

Varsler til en låst telefon krever push fra en tjener og samtykke, og er ikke bygget.

### Mens noe venter (#1059, ADR 20270101-6wx4)

Har oppskriften rekkefølge i stegene, og går det en timer for noe som passer seg selv, sier Neste-knappen om neste steg
kan gjøres imens eller må vente. Må det vente, kan ett senere steg tilbys over knappen («Kan gjøres imens, om du vil»).
Det er alltid frivillig, og Neste virker som før uansett. Velger kokken forslaget, åpnes det steget, med «Gjort, tilbake
til» og «Tilbake uten å gjøre dette nå». Et steg som er gjort på forhånd, hoppes over når turen kommer til det, og kan
ses igjen med Forrige. Går man til et steg fra timeren sin, fører Neste tilbake til plassen man kom fra.

Er det ikke noe nyttig å gjøre, sies ingenting om det. Det finnes ingen egen visning av ventetid, ingen klokke på
kokken og ingen forslag om oppvask eller borddekking. Uten rekkefølge i dataene er alt steg for steg som før. Reglene
står i `waitAdvice` (`packages/domain/src/stepFlow.ts`).

### Navngitte beholdere koblet til steg (ADR 0145)

Beholder-reglene R1–R11 (ADR 0052) sier at forberedelsesstegene skal legge klargjorte ingredienser i
NAVNGITTE mellomlagringsbeholdere, og tilberedingsstegene skal hente fra samme beholder. Dette var i
starten kun fri tekst i stegets `text`. `RecipeStep` bærer nå beholder-koblingen maskinlesbart:
`introducesContainers` (beholdere et forberedelsessteg fyller, med etikett) og `usesContainerIds`
(beholder-id-er et tilberedingssteg henter fra). Etiketten defineres ÉN gang (der beholderen innføres),
så seksjonene aldri kan vise to ulike navn for samme beholder. Den rene `checkStepContainerConsistency`
verifiserer koblingen (ukjent/for tidlig brukt/dobbelt innført/ubrukt beholder). **Komplett ende-til-ende:**
pipelinen løfter inkonsistenser til en `container_inconsistency`-review-issue (rettes via `edit_steps`),
agent-prompten (`guided-step-generation@0.5.0`, regel R12) emitterer feltene, cook-UI-et tar beholderne
inn i «Finn frem utstyret»-sjekklista og viser «Ha klart i …»/«Hent fra …» per steg, og feltene
persisteres i den eksisterende `structured_steps`-jsonb-en (ingen migrasjon).

## Bevisst utelatt nå

Ingen implementering i denne omgang. Notatet finnes for at funksjonen skal håndteres på et naturlig
tidspunkt – fortrinnsvis blir `RecipeStep`-modelleringen vurdert før vi får mye fritekst-innhold.
