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
Tzatziki (4 porsjoner, 8 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Tzatziki (src-wikibooks-cookbook).

Skårer:
### health = 66.6/100 (confidence 58 %, health-recipe@1.3.0)
  Rettens helseskår (health-recipe@1.3.0, nutrient profiling + kostråd-matgruppe) fra massevektet næringsprofil per 100 g (100 av 100 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 15.7, vekt 35 %); Uheldig næringsbelastning (bidrag 33.9, vekt 35 %); Makroprofil/forholdstall (bidrag 9.6, vekt 20 %); Kostråd-samsvar (matgruppe) (bidrag 7.5, vekt 10 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 6 av 8 linjer fikk masse; uløste linjer inngår ikke. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 76.0/100 (confidence 41 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 23.6, vekt 28 %); Arealbeslag (bidrag 13.4, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 6.4, vekt 11 %); Vannbruk (bidrag 4.7, vekt 11 %); Biodiversitet og avskoging (bidrag 17.8, vekt 22 %); Eutrofiering og forsuring (bidrag 10.1, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 6 av 8 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### ethics = 71.1/100 (confidence 24 %, ethics-recipe@1.1.0)
  Rettens etikkskår (ethics-recipe@1.1.0): geometrisk middel av rettens delskårer (dyrevelferd ikke vurdert).
  Delskårer: Helse (rett) (bidrag 66.6, vekt 50 %); Miljø (rett) (bidrag 76.0, vekt 50 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,50 × (Miljø/100)^0,50. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 6 av 8 linjer fikk masse; uløste linjer inngår ikke. | Dyrevelferd ikke vurdert (mangler data): Retten har dyrevelferds-relevante ingredienser (Yoghurt naturell), men ingen har kildebelagt velferdsdata ennå – dyrevelferd er ikke vurdert (ikke en dårlig skår). Etikk er beregnet uten dyrevelferd og er derfor mer usikker.

Forklaring (kort): Tzatziki er en gresk yoghurtsaus med agurk, hvitløk og dill. Den får en helseskår på 67/100, en miljøskår på 76/100 og en samlet etikkskår på 71/100. Næringstallene er kildebelagte for alle ingrediensene, så helsetallet er middels sikkert. Dyrevelferd er ikke vurdert ennå fordi yoghurtens kildedyr ikke er registrert, og det trekker sikkerheten i etikktallet ned.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.3.0, environment-recipe@1.1.0 og ethics-recipe@1.1.0 over rettens masse-løste ingredienser (75 % massedekning; salt og pepper er uspesifiserte og bidrar ikke). Helse (66,6; konfidens 58 %) bygger på massevektet næringsprofil per 100 g fra Matvaretabellen; yoghurt-utkastet låner næring deklarativt fra «Yoghurt, naturell» (matvarekode 01.011, ADR 0130). Miljø (76,0; konfidens 41 %) er massevektet intensitet fra Poore & Nemecek, der yoghurten er mappet til produktet «Milk». Dyrevelferd er ikke beregnet (kildedyr ikke registrert for yoghurt-utkastet). Etikk (71,1; konfidens 24 %) aggregerer de tilgjengelige delskårene; den lave konfidensen reflekterer at velferdsdimensjonen mangler.
Forbehold: Dyrevelferd er ikke vurdert: yoghurt-utkastet mangler registrert kildedyr (melkeku); registreres det, re-beregnes etikkskåren. | Yoghurtens næringsdata er et deklarativt lån fra «Yoghurt, naturell» i Matvaretabellen – samme vare, men lånet er merket med egen sporbarhet. | Salt og hvit pepper doseres etter smak og er ikke med i masseberegningen (75 % massedekning). | Skårene er beregnet fra rå råvarer; avrenning av yoghurt og agurk endrer konsistens, ikke næringsprofilen vesentlig.
