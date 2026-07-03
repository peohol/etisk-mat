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
Speilegg (1 porsjoner, 1 ulike ingredienser).

## Evidenspakke
Kilde: Speilegg (src-admin-manual-entry).

Skårer:
### health = 59.5/100 (confidence 86 %, health-recipe@1.3.0)
  Rettens helseskår (health-recipe@1.3.0, nutrient profiling + kostråd-matgruppe) fra massevektet næringsprofil per 100 g (100 av 100 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 16.1, vekt 35 %); Uheldig næringsbelastning (bidrag 31.2, vekt 35 %); Makroprofil/forholdstall (bidrag 7.2, vekt 20 %); Kostråd-samsvar (matgruppe) (bidrag 5.0, vekt 10 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 50.9/100 (confidence 53 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (60 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 20.8, vekt 28 %); Arealbeslag (bidrag 13.6, vekt 17 %); Vannbruk (bidrag 5.3, vekt 11 %); Eutrofiering og forsuring (bidrag 11.2, vekt 11 %); Pesticid- og økotoksisk belastning (bidrag 0.0, vekt 11 %); Biodiversitet og avskoging (bidrag 0.0, vekt 22 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Pesticid- og økotoksisk belastning: Krever økotoksisitetsbevis (CTUe) for retten. | Biodiversitet og avskoging: Krever avskogings-/biodiversitetsbevis – ikke tilgjengelig ennå. | Vi har data for bare deler av dette, så vurderingen er ufullstendig. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 62.0/100 (confidence 35 %, welfare-recipe@1.1.0)
  Rettens dyrevelferd (welfare-recipe@1.1.0): massevektet over 1 av 1 animalske ingredienser med velferdsdata.
  Delskårer: Egg (bidrag 62.0, vekt 100 %)
  Forbehold: Massevektet welfare@1.0.0 over rettens animalske ingredienser med velferdsdata (intensiv størrelse). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt.

### ethics = 57.2/100 (confidence 53 %, ethics-recipe@1.1.0)
  Rettens etikkskår (ethics-recipe@1.1.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 59.5, vekt 30 %); Miljø (rett) (bidrag 50.9, vekt 35 %); Dyrevelferd (rett) (bidrag 62.0, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt.

Forklaring (kort): Speilegg er ett egg stekt i panne. Retten får en helseskår på 60/100, en miljøskår på 51/100, en dyrevelferdsskår på 62/100 og en samlet etikkskår på 57/100. Næringstallet er kildebelagt for egget, så helsetallet er ganske sikkert. Miljø- og etikktallene har lavere sikkerhet fordi egget mangler enkelte miljødata, og dyrevelferdstallet bygger på et grovt anslag for egg fra intensivt hold.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.3.0, environment-recipe@1.1.0, welfare-recipe@1.1.0 og ethics-recipe@1.1.0 over rettens masse-løste ingredienser (100 % massedekning; ett egg). Helse (59,5; konfidens 86 %) bygger på massevektet næringsprofil per 100 g fra Matvaretabellen. Miljø (50,9; konfidens 53 %) er massevektet intensitet fra Poore & Nemecek; pesticid-/økotoksisk belastning (vekt 11 %) og biodiversitet/avskoging (vekt 22 %) mangler bevis og bidrar 0. Dyrevelferd (62,0; konfidens 35 %) er welfare@1.0.0 for egg (intensiv størrelse), eneste animalske ingrediens. Etikk (57,2; konfidens 53 %) er geometrisk middel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35.
Forbehold: Miljøskåren mangler bevis for økotoksisitet og biodiversitet/avskoging; disse delene teller 0 og trekker sikkerheten ned. | Dyrevelferdsskåren har lav konfidens (35 %) og bygger på en grov størrelse for egg fra intensivt hold. | Skårene er beregnet fra rått egg; steking endrer nærings- og miljøprofilen noe.
