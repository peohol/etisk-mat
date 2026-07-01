# Fase A – Bevis at agentene lager gode oppskrifter (ende-til-ende)

> Dato: 2026-07-01. Kjørt av KI-agenten via Routine-fil-håndtrykket (ADR 0053/0140), uten betalt
> API-nøkkel: agenten leste hver prompt-fil og skrev `response.json` for hvert LLM-steg, akkurat som
> orkestratoren forventer. Deterministiske steg (acquire-gaps, bevis, skåring, publiseringsgate) kjørte
> som vanlig. Kilde: Wikibooks Cookbook (`src-wikibooks-cookbook`, godkjent crawlekilde, ADR 0086).

## Hva ble kjørt

Fem NYE oppskrifter ble hentet fra Wikibooks Cookbook (lagt til den kuraterte crawle-frølista i
`packages/recipe-crawler/src/seed.ts`, hver verifisert som en faktisk oppskriftsside) pluss én kjent
ikke-oppskrift for å teste avvisning:

| Oppskrift | Kilde | Sluttstatus | Kommentar |
|-----------|-------|-------------|-----------|
| **Havregrøt** | Cookbook:Oat Porridge | **published** | Ren happy-path. Full massedekning, all næring kildebelagt. |
| **Falafel** | Cookbook:Falafel | **needs_review** | Frityrolje + pitabrød er uspesifisert mengde → gaten holder til review (som designet). |
| **Rød linsesuppe** | Cookbook:Red Lentil Soup | **needs_review** | Mengde i fritekstnotat («1–2 ss») + lav miljø-confidence → review. |
| Fried Rice | Cookbook:Fried Rice | extracted (parkert) | «Mal», ikke en definert rett: nesten alle mengder mangler + stor valgfri kjøttseksjon. Se funn #6. |
| Caprese-salat | Cookbook:Caprese Salad | extracted (parkert) | Løst spesifisert (relativ mengde, «noen blader», valgfritt krydder). |
| Hummus | Cookbook:Hummus | **rejected** | Oversiktsside uten ingrediensliste/fremgangsmåte → korrekt avvist `not_a_recipe` (ADR 0134). |

**Leveranse:** Havregrøt er kjørt HELT til `published`, og Falafel + Rød linsesuppe til `needs_review`
(gyldige terminaltilstander). Hummus ble korrekt avvist. Hele pipelinen (ekstraksjon → standardisering
→ dedup → kanonisering → acquire-gaps → bevis → skåring → forklaring → veiledede steg → skeptiker +
publiseringsgate) er dermed verifisert ende-til-ende via fil-håndtrykket.

## Kvalitetsvurdering per steg

- **Ekstraksjon (`recipe-extraction@0.2.0`):** God. Beholdt kildespråk/ordlyd, skilte
  ingredienslinjer fra prosa, håndterte seksjoner (Fried Rice: Spices / Meat). Avviste hummus-
  oversiktssida rent. **Svakhet (#6):** aksepterer under-spesifiserte «maler» (Fried Rice) som
  komplette oppskrifter fordi de har *en* ingrediensliste + *noen* trinn.
- **Standardisering (`recipe-standardization@0.7.0`):** God oversettelse til bokmål og
  enhetsomregning (cups→ml, lb→g). Delenhet-håndtering (hvitløksfedd → `stk`+`countedUnit`+kildebelagt
  6 g) fungerte. **Funn #3:** `servings` er påkrevd i domeneskjemaet, men kilden oppgir det ikke alltid
  (Falafel) – agenten må da anslå et strukturelt porsjonstall.
- **Dedup (`recipe-dedup@0.1.0`):** Fungerte. Grensetilfellet Rød linsesuppe vs. eksisterende «Rød
  linsegryte» ble vurdert som distinkt (suppe vs. gryte, mye mer væske) med moderat confidence.
- **Kanonisering (`recipe-canonicalization@0.1.0`):** God match mot korpuset. Skilte korrekt malt
  koriander (krydder) fra fersk koriander (urt). **Funn #4:** kanoniserings-prompten kan være «stale»
  rett etter at acquire-gaps utvider korpuset – ferskhetssjekken fanger det og regenererer prompten,
  men det koster en ekstra svarrunde per oppskrift.
- **Auto-innhenting (acquire-gaps, ADR 0076):** Hentet automatisk fire nye ingredienser fra
  Matvaretabellen (kikerter, pitabrød, solsikkeolje, spisskummen) med næring + miljø + pris.
  **Funn #2 (viktig):** navne-matcheren bommet på norske variantnavn – «koriander malt» traff ikke
  «Korianderfrø»/«Koriander, tørket», «kajennepepper» ikke «Pepper, cayenne, rød», «laurbærblad» ikke
  «Laurbærblad, tørket» – selv om alle finnes i Matvaretabellen. Dermed ble ingredienser opprettet som
  tomme utkast og holdt oppskriften tilbake, i stedet for å bli hentet.
- **Skåring:** Deterministisk og forklarbar. Havregrøt fikk fulle skårer (helse 76, miljø 59, velferd
  59, etikk 64) med full massedekning. Falafel (helse 92) og Rød linsesuppe (helse 85) skåret godt.
  **Funn #1 (bug, FIKSET):** levedyktighets-/tom-side-gaten ignorerte datalån.
- **Forklaring (`explanation-generation@0.1.0`):** God. Kort + teknisk tekst med ærlige forbehold
  (lav confidence, rå råvarer, uspesifisert frityrolje ikke medregnet).
- **Veiledede steg (`guided-step-generation@0.5.0`):** God. Fire-fase mise en place med navngitte
  beholdere maskinlesbart koblet (`introducesContainers`/`usesContainerIds`, R12) og timere.

## Funn og feil

### #1 – Levedyktighets-gaten ignorerte datalån (BUG – fikset i denne PR-en)
`assessIngredientReadiness` (ADR 0093/0098) holdt en oppskrift tilbake som «tom ingrediensside» hvis en
substansiell ingrediens manglet eget næringsbevis – MEN den tok ikke hensyn til datalån (ADR 0130/0131).
Kajennepepper låner næring fra chilipulver, og skåringen (`runScoreStep`) union-er den lånte næringen
inn – men gaten kjørte FØR skåringen og så kajennepepper som tom, så Falafel ble feilaktig holdt tilbake
(`blocked_on_ingredients`) selv om skåringen straks ville fylt hullet.

**Fiks:** gaten er nå lån-bevisst. `runGatherEvidenceStep` bygger settet av ingredienser som får lånt
næring (samme aktive lån – seed ∪ DB-store – som skåringen bruker) og sender det til
`assessIngredientReadiness`, som ikke lenger flagger en låntaker som tom ingrediensside. Enhetstest lagt
til (`ingredientReadiness.test.ts`). Prinsipp 9 er urørt: lånte tall er fortsatt deterministiske og
kildebelagte, aldri LLM-produsert.

### #2 – acquire-gaps-matcheren bommer på norske variantnavn (gjenstår)
Ingredienser som FINNES i Matvaretabellen ble ikke funnet fordi den utledede søkestrengen (fra
ingrediens-sluggen) ikke matchet katalognavnet: «koriander malt» ≠ «Korianderfrø», «kajennepepper» ≠
«Pepper, cayenne, rød», «laurbærblad» ≠ «Laurbærblad, tørket» (diakritikk-fold æ→? traff ikke).
Konsekvens: oppskrifter holdes unødig tilbake på ingredienser som er fullt tilgjengelige. I denne
kjøringen ble de manuelt hentet med `acquire --food-id` (06.194 Korianderfrø, 06.177 Laurbærblad) og
oppskriftene re-kanonisert mot korpuset. **Anbefalt oppfølging:** styrk matcheren (ordrekkefølge-
uavhengig token-match, «malt/tørket»-synonymer, bedre æ/ø/å-folding), eller la acquire-gaps foreslå
kandidat-food-id-er til review i stedet for å gi opp.

### #3 – `servings` er påkrevd selv når kilden ikke oppgir det
`Recipe.servings` er `z.number().int().positive()` (ikke valgfri). Falafel-kilden oppgir ingen
porsjoner, så standardiserings-agenten må anslå et tall (satt til 4). Dette er et strukturelt tall
(trengs til per-porsjon-skalering), men det er en «finn på et tall»-situasjon som bør vurderes: enten
gjøre feltet valgfritt, eller dokumentere at et anslag er tillatt for `servings` spesifikt.

### #4 – Kanoniserings-prompten blir «stale» rett etter acquire-gaps
Kanoniserings-prompten skrives ved import (dedup-submit), FØR acquire-gaps utvider korpuset. Ferskhets-
sjekken oppdager at korpuset har endret seg og regenererer prompten ved submit (trygt), men det koster
en ekstra svarrunde per oppskrift. Kan unngås ved å (re)generere kanoniserings-prompten ETTER
acquire-gaps.

### #5 – Cayenne kolliderer med «pepper»-sluggen
`acquire --food-id 06.165` («Pepper, cayenne, rød») gir slug «pepper» → kolliderer med eksisterende
`ing-mvt-pepper`, så cayenne kan ikke hentes som en distinkt ingrediens via navne-sluggen. Kajennepepper
dekkes derfor fortsatt av datalånet fra chilipulver (ADR 0130), som nå fungerer takket være #1-fiksen.
Egen kildebelagt cayenne-oppføring krever en slug-strategi som skiller den fra «pepper».

### #6 – Ekstraksjon aksepterer under-spesifiserte «maler»
Fried Rice er i praksis en teknikk-mal («velg hvilke ingredienser og hvor mye»), ikke en definert rett:
ingen mengder, «Aromatics (e.g. …)», og en stor valgfri kjøttseksjon. Ekstraksjonen godtar den fordi den
har en ingrediensliste + trinn. Videre i pipelinen ville den enten blitt holdt tilbake (mange tomme
krydder-sider) eller havnet i `needs_review` (alt uspesifisert). Bør vurderes: en heuristikk som flagger
oppskrifter der en stor andel linjer mangler mengde, som «mal – ikke publiserbar som konkret oppskrift».

### #7 – Publiseringsgaten ruter riktig til review (fungerer som designet, ikke en feil)
Falafel (uspesifisert frityrolje + tilbehør) og Rød linsesuppe (mengde i fritekstnotat) ble korrekt
stoppet til `needs_review` av publiseringsgaten, i tråd med akseptansekriteriene i
`pipeline-admin-vision.md` («Ingen publisert oppskrift med udefinert mengde eller mengde i fritekstnote»).
Dette bekrefter at review-rutingen virker. Merk: «1–2 ss» i notatet på Rød linsesuppe er en reell
standardiserings-svakhet (mengde skal ikke ligge i note) som detektoren fanget korrekt.

## Korpus-tilvekst (kildebelagt, Matvaretabellen)

Nye kildebelagte ingredienser lagt til korpuset som del av kjøringen (auto via acquire-gaps + manuelt
via `acquire --food-id` der matcheren bommet): kikerter, pitabrød, solsikkeolje, spisskummen (auto);
korianderfrø, laurbærblad (food-id). Alle med næring fra Matvaretabellen; miljø/pris der tilgjengelig.

## Hva fungerer godt

- Fil-håndtrykket driver hele pipelinen uten API-nøkkel; hvert steg validerer strengt mot Zod-skjema.
- Determinismen holder: skårer, masse, næring hentes fra kode/kilder, aldri fra LLM (prinsipp 9).
- Provenance/ferskhet: dedup- og kanoniserings-prompter regenereres når korpuset endrer seg.
- Publiseringsgaten håndhever akseptansekriteriene (udefinert mengde/mengde-i-note → review).
- Avvisning av ikke-oppskrifter (hummus) fungerer rent.

## Anbefalt oppfølging (ny TODO)

1. Styrk acquire-gaps navne-matcheren, eller la den foreslå kandidat-food-id-er til review (#2).
2. Vurder `servings` valgfri, eller dokumentér anslag (#3).
3. (Re)generer kanoniserings-prompten etter acquire-gaps (#4).
4. Slug-strategi for cayenne vs. pepper (#5).
5. «Mal-detektor» i ekstraksjon/review for oppskrifter der de fleste mengdene mangler (#6).
