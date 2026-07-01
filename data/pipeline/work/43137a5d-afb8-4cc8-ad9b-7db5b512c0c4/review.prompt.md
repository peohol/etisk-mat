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
Falafel (4 porsjoner, 11 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Falafel (src-wikibooks-cookbook).

Skårer:
### health = 92.1/100 (confidence 65 %, health-recipe@1.3.0)
  Rettens helseskår (health-recipe@1.3.0, nutrient profiling + kostråd-matgruppe) fra massevektet næringsprofil per 100 g (100 av 100 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 31.7, vekt 35 %); Uheldig næringsbelastning (bidrag 33.1, vekt 35 %); Makroprofil/forholdstall (bidrag 18.4, vekt 20 %); Kostråd-samsvar (matgruppe) (bidrag 8.9, vekt 10 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 9 av 11 linjer fikk masse; uløste linjer inngår ikke. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 67.6/100 (confidence 61 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 20.6, vekt 28 %); Arealbeslag (bidrag 7.1, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 9.6, vekt 11 %); Vannbruk (bidrag 3.6, vekt 11 %); Biodiversitet og avskoging (bidrag 17.8, vekt 22 %); Eutrofiering og forsuring (bidrag 8.9, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 9 av 11 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### ethics = 78.9/100 (confidence 63 %, ethics-recipe@1.1.0)
  Rettens etikkskår (ethics-recipe@1.1.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 92.1, vekt 50 %); Miljø (rett) (bidrag 67.6, vekt 50 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,50 × (Miljø/100)^0,50. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 9 av 11 linjer fikk masse; uløste linjer inngår ikke. | Dyrevelferd ikke aktuelt: Retten har ingen animalske ingredienser (med løst masse); dyrevelferd er ikke aktuelt.

Forklaring (kort): Falafel er en plantebasert rett av kikerter, løk, hvitløk, persille og krydder som formes til baller og stekes. Den får en helseskår på 92/100, en miljøskår på 68/100 og en samlet etikkskår på 79/100. Kikerter og grønnsaker gir en god næringsprofil. Frityroljen er ikke tallfestet og teller ikke med, så det reelle fettinnholdet i den ferdig stekte retten er høyere enn tallene viser.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.3.0, environment-recipe@1.1.0 og ethics-recipe@1.1.0 over rettens masse-løste ingredienser (full massedekning av de tallfestede linjene). Helse (92,1; konfidens 65 %) bygger på massevektet næringsprofil per 100 g fra Matvaretabellen, dominert av kikerter. Miljø (67,6; konfidens 61 %) er massevektet intensitet fra Poore & Nemecek m.fl. Etikk (78,9; konfidens 63 %) er 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35; dyrevelferd er ikke aktuelt (ingen animalske ingredienser). Kajennepepper låner næring fra chilipulver (ADR 0130). Solsikkeolje til frityr er merket som uspesifisert mengde og inngår ikke i beregningen.
Forbehold: Frityroljen er ikke tallfestet (uspesifisert mengde), så fettopptaket ved steking er ikke med i skårene – den ferdige retten er fetere enn de rå råvarene tilsier. | Kilden er selvmotsigende om kikertene er avrente (hermetiske) eller bløtlagt fra tørre; mengden 480 g er brukt som oppgitt. | Kajennepepper har ingen egen oppføring i Matvaretabellen og låner næring fra chilipulver (lavere sikkerhet). | Pitabrød til servering er merket som tilbehør og teller ikke med i skårene.
