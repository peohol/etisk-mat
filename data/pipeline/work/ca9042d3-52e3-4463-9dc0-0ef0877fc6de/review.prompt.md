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

### ethics = 74.5/100 (confidence 28 %, ethics-recipe@1.1.0)
  Rettens etikkskår (ethics-recipe@1.1.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 75.9, vekt 50 %); Miljø (rett) (bidrag 73.1, vekt 50 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,50 × (Miljø/100)^0,50. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 1 av 6 linjer fikk masse; uløste linjer inngår ikke. | Dyrevelferd ikke aktuelt: Retten har ingen animalske ingredienser (med løst masse); dyrevelferd er ikke aktuelt.

Forklaring (kort): Caprese-salat får en helseskår på 76/100, en miljøskår på 73/100 og en samlet etikkskår på 75/100. Det er en enkel, plantebasert salat av tomat, mozzarella og basilikum. Kun tomaten har en oppgitt mengde – resten av ingrediensene («noen blader», «etter smak», «til dryssing») mangler mengde i kilden, så massedekningen er lav (17 %) og sikkerheten på skårene er derfor moderat til lav.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.3.0, environment-recipe@1.1.0 og ethics-recipe@1.1.0 over rettens masse-løste ingredienser (massedekning 17 %: kun tomaten bærer masse, øvrige 5 linjer har unspecifiedQuantity og inngår ikke). Helse (75,9; konfidens 14 %) er nutrient profiling per 100 g; alle 6 ingredienser har næringskilde, men lav massedekning gir lav confidence. Miljø (73,1; konfidens 53 %) er massevektet intensitet; 60 av 90 vektpoeng dekket (klima, areal, vann, eutrofiering/forsuring dekket; pesticid/økotoksisitet og biodiversitet mangler bevis). Etikk (74,5; konfidens 28 %) er det geometriske middelet 100 × (Helse/100)^0,50 × (Miljø/100)^0,50; dyrevelferd er ikke aktuelt (ingen animalsk råvare med løst masse – mozzarella er meieri, men uten løst mengde).
Forbehold: Massedekning kun 17 %: basilikum, mozzarella, olivenolje, balsamicoeddik og italiensk krydder er oppgitt uten mengde («noen blader», «etter smak», «til dryssing») og inngår ikke i massen. Tomaten (1 stk) dominerer derfor skåren. | Mozzarella og italiensk krydder mangler ernæringskilde (nye ingrediensutkast uten Matvaretabellen-treff) – dekker 4 av 6 ingredienser på næring. | Pesticid-/økotoksisitetsbevis og biodiversitetsbevis for miljøskåren mangler ennå for flere av ingrediensene. | Skårene er beregnet fra rå råvarer; retten spises rå/urørt, så tilberedning påvirker ikke profilen nevneverdig.
