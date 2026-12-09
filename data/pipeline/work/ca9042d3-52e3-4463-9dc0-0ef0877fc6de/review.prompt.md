# Oppgave (versjon skeptic-review@0.1.0)
Du er en skeptisk kvalitetsrevisor. Angrip evidenspakken for denne oppskriften og let etter svakheter.
Produser JSON som validerer mot SkepticReview-skjemaet i @etisk-mat/domain.

## Regler
- All brukerrettet tekst skal være på norsk bokmål.
- Tillatte visningsenheter er: g, ml, ts, ss, stk. Intern beregning skjer i gram/ml. For stk må kanonisk mengde (g/ml) være sporbar (standardvekt per stykk eller eksplisitt oppgitt).
- Oppgi alltid kilde/provenance. Ikke finn på fakta eller kilder.
- Marker usikkerhet eksplisitt med et confidence-tall mellom 0 og 1.
- Utdata SKAL være gyldig JSON som validerer mot det oppgitte skjemaet.
- Ikke hent data ved fri crawling av tilfeldige nettsider.
- Du skal IKKE hente nye kilder. Vurder kun det som ligger i evidenspakken.

## Let spesifikt etter
- svak eller feilprioritert kildebruk (jf. kildehierarkiet)
- sannsynlige merge-feil i ingrediensidentitet
- oversettelsesfeil
- ugyldige enhetskonverteringer
- overtolkning av observasjonelle studier
- skjult usikkerhet og confidence som er høyere enn dekningen tilsier
- konflikt mellom kilder
- logiske feil i etikk-/skåringssammenslåing
- tall som ser mer presise ut enn grunnlaget tillater

## Statusregler
- 'pass': ingen kritiske funn og ingen publiseringsblokkere.
- 'pass_with_warnings': kun ikke-kritiske funn; ingen publiseringsblokkere.
- 'fail': minst ett kritisk funn ELLER én publiseringsblokker. Røde flagg MÅ gi 'fail'.

## Subjekt (oppskrift)
Caprese-salat (2 porsjoner, 6 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Caprese Salad (src-wikibooks-cookbook).

Skårer:
### health = 75.9/100 (confidence 14 %, health-recipe@1.3.0)
  Rettens helseskår (health-recipe@1.3.0, nutrient profiling + kostråd-matgruppe) fra massevektet næringsprofil per 100 g (100 av 100 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 22.1, vekt 35 %); Uheldig næringsbelastning (bidrag 35.0, vekt 35 %); Makroprofil/forholdstall (bidrag 10.0, vekt 20 %); Kostråd-samsvar (matgruppe) (bidrag 8.8, vekt 10 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 1 av 6 linjer fikk masse; uløste linjer inngår ikke. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 73.1/100 (confidence 53 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (60 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 28.1, vekt 28 %); Arealbeslag (bidrag 21.6, vekt 17 %); Vannbruk (bidrag 9.6, vekt 11 %); Eutrofiering og forsuring (bidrag 13.9, vekt 11 %); Pesticid- og økotoksisk belastning (bidrag 0.0, vekt 11 %); Biodiversitet og avskoging (bidrag 0.0, vekt 22 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 1 av 6 linjer fikk masse; uløste linjer inngår ikke. | Pesticid- og økotoksisk belastning: Krever økotoksisitetsbevis (CTUe) for retten. | Biodiversitet og avskoging: Krever avskogings-/biodiversitetsbevis – ikke tilgjengelig ennå. | Vi har data for bare deler av dette, så vurderingen er ufullstendig. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 100.0/100 (confidence 17 %, welfare-recipe@2.0.0)
  Rettens dyrevelferd (welfare-recipe@2.0.0): helt plantebasert rett – ingen direkte dyrevelferdsbelastning fra animalske ingredienser, så skåren er en faktisk vurdert 100.
  Delskårer: Plantebasert rett (bidrag 100.0, vekt 100 %)
  Forbehold: Dyrevelferdsskåren uttrykker i hvilken grad retten unngår eller begrenser direkte dyrevelferdsbelastning fra animalske ingredienser. En helt plantebasert rett får 100. Animalske ingredienser trekker ned etter kaloriandel og vurdert produksjonsvelferd (kalorivektet potensmiddel, r = 0,5). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 1 av 6 linjer fikk masse; uløste linjer inngår ikke. | Noen ingredienslinjer kunne ikke løses fullt ut; det senker sikkerheten i den plantebaserte vurderingen. | Animalsk garnityr uten oppgitt mengde er neglisjerbart og ikke tatt med i skåren: ing-mozzarella.

### ethics = 82.5/100 (confidence 24 %, ethics-recipe@2.0.0)
  Rettens etikkskår (ethics-recipe@2.0.0): vektet geometrisk middel av helse/miljø/dyrevelferd (0,30/0,35/0,35).
  Delskårer: Helse (rett) (bidrag 75.9, vekt 30 %); Miljø (rett) (bidrag 73.1, vekt 35 %); Dyrevelferd (rett) (bidrag 100.0, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 1 av 6 linjer fikk masse; uløste linjer inngår ikke. | Helt plantebasert rett: dyrevelferd = 100, så velferdsleddet i etikkformelen blir 1 (ingen velferds-cap).

Forklaring (kort): Caprese-salat får en helseskår på 76/100, en miljøskår på 73/100, en dyrevelferdsskår på 100/100 og en samlet etikkskår på 83/100. Helse-, velferds- og etikktallene er svært usikre fordi bare 1 av 6 ingredienslinjer har en oppgitt mengde – resten er «etter smak», så vi vet lite om hvor mye av hver råvare retten faktisk inneholder. Dyrevelferd settes til 100 fordi mozzarellaen er oppgitt uten mengde og dermed teller som et ubetydelig garnityr; retten vurderes derfor som plantebasert i skåringen. Les tallene som grove anslag.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.3.0, environment-recipe@1.1.0, welfare-recipe@2.0.0 og ethics-recipe@2.0.0 over rettens masse-løste ingredienser (massedekning 17 %: 1 av 6 linjer fikk masse). Helse (75,9; konfidens 14 %) er massevektet næringsprofil per 100 g: Gunstig næringstetthet (bidrag 22,1, vekt 35 %), Uheldig næringsbelastning (bidrag 35,0, vekt 35 %), Makroprofil/forholdstall (bidrag 10,0, vekt 20 %) og Kostråd-samsvar (bidrag 8,8, vekt 10 %). Miljø (73,1; konfidens 53 %) er massevektet intensitet (60 av 90 vektpoeng dekket): Klimagassutslipp (28,1, vekt 28 %), Arealbeslag (21,6, vekt 17 %), Eutrofiering og forsuring (13,9, vekt 11 %) og Vannbruk (9,6, vekt 11 %); Pesticid- og økotoksisk belastning (0,0, vekt 11 %) og Biodiversitet og avskoging (0,0, vekt 22 %) mangler bevis. Dyrevelferd (100,0; konfidens 17 %) er en vurdert 100: det animalske garnityret (mozzarella, ing-mozzarella) er oppgitt uten mengde, regnes som neglisjerbart og er ikke tatt med, så retten skåres som plantebasert (bidrag 100,0, vekt 100 %). Etikk (82,5; konfidens 24 %) er det geometriske middelet 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35.
Forbehold: Svært ufullstendig masse: bare 1 av 6 ingredienslinjer har en oppgitt mengde, så helse-, velferds- og etikktallene hviler på et tynt grunnlag og bør leses som grove anslag. | Dyrevelferdsskåren på 100 skyldes at mozzarellaen er oppgitt uten mengde og derfor teller som ubetydelig garnityr; får mozzarellaen en mengde, vil velferds- og etikktallene kunne endres. | Miljøtallet mangler økotoksisitetsbevis (CTUe) og avskogings-/biodiversitetsbevis, så pesticid- og biodiversitetsleddene bidrar 0 og vurderingen er ufullstendig. | Helseskåren er beregnet fra rå råvarer og er en heuristisk nutrient profiling med foreløpige terskler, ikke en validert medisinsk helsevurdering.

Beskjeder fra redaksjonen (forrige vurderingsrunde) – kontroller at de er fulgt:
- Ubrukt utstyr/beholder: Kniv: Alle tre utstyrsdelene (kniv, skjærefjøl, serveringsfat) brukes faktisk, så de beholdes og nevnes nå én gang i stegene i stedet for å fjernes. Løser alle tre utstyrsproblemene i caprese-salaten ved neste kjøring. Innholdet og rekkefølgen i stegene er ellers som i kilden; bare utstyret er gjort eksplisitt og stegene er slått sammen der det var naturlig. Kontroll: Kniv, skjærefjøl og serveringsfat trengs alle (skjære tomaten, anrette), så det er riktig å nevne dem i stegene framfor å fjerne dem. Stegene har samme innhold og rekkefølge som kilden, på korrekt bokmål, uten nye ingredienser eller mengder.
- Uklar/uspesifisert mengde (linje 2): Basilikum (caprese, linje 1) er en fersk urt med notatet «noen blader», ikke valgfri. Peders regel ca1e3124 (2026-12-09, valgt svar gir accept_unspecified): ferske urter uten mengde kan publiseres slik de står og regnes ikke med i skårene. Notatet «noen blader» beholdes. Kontroll: Basilikum (linje 1) er en fersk urt, ikke merket valgfri, med notatet «noen blader». Avgjort regel ca1e3124 sier at ferske urter uten mengde kan publiseres slik de står og ikke regnes med i skårene; unntaket (valgfrie urter fjernes) gjelder ikke her. accept_unspecified er lovlig handling, ingen tall er satt, og notatet beholdes. Stegene (ett blad per skive) er fortsatt i samsvar.
- Uklar/uspesifisert mengde (linje 4): Olivenolje (caprese, linje 3) har notatet «til dryssing». Peders regel 6b54d4c1 (2026-12-09, valgt svar gir accept_unspecified): linjer merket «til dryssing» kan publiseres uten mengde og regnes ikke med i skårene. Kontroll: Olivenolje (linje 3) er ikke valgfri og har notatet «til dryssing», som er nøyaktig det avgjort regel 6b54d4c1 dekker: linjer merket «etter smak» eller «til dryssing» kan publiseres uten mengde og regnes ikke med i skårene. accept_unspecified er lovlig, ingen tall er satt, notatet beholdes, og steg 5 («drypp litt ... olivenolje») stemmer med dette.
- Uklar/uspesifisert mengde (linje 5): Balsamicoeddik (caprese, linje 4) har notatet «til dryssing». Peders regel 6b54d4c1 (2026-12-09, valgt svar gir accept_unspecified): linjer merket «til dryssing» kan publiseres uten mengde og regnes ikke med i skårene. Kontroll: Balsamicoeddik (linje 4) er ikke valgfri og har notatet «til dryssing», som er dekket av avgjort regel 6b54d4c1: linjer merket «til dryssing» kan publiseres uten mengde og regnes ikke med i skårene. accept_unspecified er lovlig, ingen tall er satt, notatet beholdes, og steg 5 («drypp litt balsamicoeddik») stemmer.
