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
Osteomelett (1 porsjoner, 4 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Cheese Omelette (src-wikibooks-cookbook).

Skårer:
### health = 46.3/100 (confidence 81 %, health-recipe@1.2.1)
  Rettens helseskår (health-recipe@1.2.1, nutrient profiling) fra massevektet næringsprofil per 100 g (90 av 90 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 17.4, vekt 39 %); Uheldig næringsbelastning (bidrag 24.3, vekt 39 %); Makroprofil/forholdstall (bidrag 4.6, vekt 22 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 28.5/100 (confidence 61 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 4.4, vekt 28 %); Arealbeslag (bidrag 0.8, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 5.7, vekt 11 %); Vannbruk (bidrag 0.0, vekt 11 %); Biodiversitet og avskoging (bidrag 12.2, vekt 22 %); Eutrofiering og forsuring (bidrag 5.4, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 59.6/100 (confidence 32 %, welfare-recipe@1.0.0)
  Rettens dyrevelferd (welfare-recipe@1.0.0): massevektet over 3 animalske ingredienser.
  Delskårer: Egg (bidrag 19.5, vekt 31 %); Gulost (bidrag 37.6, vekt 64 %); Smør (bidrag 2.5, vekt 4 %)
  Forbehold: Massevektet welfare@1.0.0 over rettens animalske ingredienser (intensiv størrelse). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt.

### ethics = 42.7/100 (confidence 53 %, ethics-recipe@1.0.1)
  Rettens etikkskår (ethics-recipe@1.0.1): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 46.3, vekt 30 %); Miljø (rett) (bidrag 28.5, vekt 35 %); Dyrevelferd (rett) (bidrag 59.6, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt.

Forklaring (kort): Osteomeletten er en enkel egg- og osterett. Den scorer middels på helse (46/100) fordi den er proteinrik, men også fettrik og salt. Miljøavtrykket er forholdsvis lavt (28/100) – egg og ost belaster mindre enn rødt kjøtt, men mer enn rene planteretter. Dyrevelferden (60/100) bygger på at egg, ost og smør kommer fra dyrehold med moderate forhold. Samlet etikkskår er 43/100. Tallene bygger på de rå råvarene, ikke den ferdig stekte retten.
Forklaring (teknisk): Skårene er massevektet fra ingrediensenes næringsprofil og miljøintensitet (Matvaretabellen for ernæring; impact-snapshot for miljø/velferd), med full massedekning (alle 4 ingredienslinjer fikk masse). Helse 46,3/100 (health-recipe@1.2.1, confidence 81 %): gunstig næringstetthet bidrar 17,4 (vekt 39 %), uheldig næringsbelastning 24,3 (vekt 39 %), makroprofil 4,6 (vekt 22 %). Miljø 28,5/100 (environment-recipe@1.1.0, confidence 61 %): største bidrag fra biodiversitet/avskoging (12,2) og pesticidbelastning (5,7). Dyrevelferd 59,6/100 (welfare-recipe@1.0.0, confidence 32 %): massevektet over egg (bidrag 19,5, vekt 31 %), gulost (bidrag 37,6, vekt 64 %) og smør (bidrag 2,5, vekt 4 %). Etikk 42,7/100 (ethics-recipe@1.0.1): geometrisk middel 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35.
Forbehold: Beregnet fra rå råvarer; den ferdig stekte retten kan avvike (vanntap, fettopptak, steking). | Heuristisk nutrient profiling, ikke en validert medisinsk helsevurdering. | Lav confidence på dyrevelferd (32 %) gjenspeiler et tynt kildegrunnlag for animalske ingredienser. | Kildens fem ulike oster er kanonisert til samlekategorien «gulost», som forenkler nærings- og miljøprofilen for ostekomponenten.
