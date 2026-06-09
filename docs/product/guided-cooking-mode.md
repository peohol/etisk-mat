# Produktnotat: Veiledet matlagingsmodus («presentasjonsmodus»)

- Status: Idé / ikke implementert (registrert for senere)
- Foreslått av: repo-eier (2026-06-09)
- Relatert: `docs/product/natural-and-count-quantities.md`, ADR 0004 (pipeline-provenance),
  prinsippene i `CLAUDE.md` (validering, versjonering, confidence, provenance)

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

## Bevisst utelatt nå

Ingen implementering i denne omgang. Notatet finnes for at funksjonen skal håndteres på et naturlig
tidspunkt – fortrinnsvis blir `RecipeStep`-modelleringen vurdert før vi får mye fritekst-innhold.
