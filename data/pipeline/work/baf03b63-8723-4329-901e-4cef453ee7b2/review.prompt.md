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
Gresk salat med vannmelon og feta (2 porsjoner, 7 ulike ingredienser).

## Evidenspakke
Kilde: Gresk salat (src-admin-manual-entry).

Skårer:
### health = 51.7/100 (confidence 84 %, health-recipe@1.3.0)
  Rettens helseskår (health-recipe@1.3.0, nutrient profiling + kostråd-matgruppe) fra massevektet næringsprofil per 100 g (100 av 100 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 12.3, vekt 35 %); Uheldig næringsbelastning (bidrag 23.5, vekt 35 %); Makroprofil/forholdstall (bidrag 10.5, vekt 20 %); Kostråd-samsvar (matgruppe) (bidrag 5.5, vekt 10 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 34.3/100 (confidence 36 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 5.6, vekt 28 %); Arealbeslag (bidrag 1.1, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 7.2, vekt 11 %); Vannbruk (bidrag 0.0, vekt 11 %); Biodiversitet og avskoging (bidrag 14.6, vekt 22 %); Eutrofiering og forsuring (bidrag 5.8, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### ethics = 42.1/100 (confidence 27 %, ethics-recipe@1.1.0)
  Rettens etikkskår (ethics-recipe@1.1.0): geometrisk middel av rettens delskårer (dyrevelferd ikke vurdert).
  Delskårer: Helse (rett) (bidrag 51.7, vekt 50 %); Miljø (rett) (bidrag 34.3, vekt 50 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,50 × (Miljø/100)^0,50. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Dyrevelferd ikke vurdert (mangler data): Retten har dyrevelferds-relevante ingredienser (Feta), men ingen har kildebelagt velferdsdata ennå – dyrevelferd er ikke vurdert (ikke en dårlig skår). Etikk er beregnet uten dyrevelferd og er derfor mer usikker.

Forklaring (kort): Gresk salat med vannmelon og feta får en helseskår på 52/100, en miljøskår på 34/100 og en samlet etikkskår på 42/100. Retten er en frisk salat av sju råvarer, der vannmelon og løk gir mye vann og lite energi per 100 g, mens feta og olivenolje bidrar med fett og salt. Alle sju ingrediensene har oppgitt mengde, så massedekningen er full (100 %) og helseskåren er nokså sikker. Miljø- og etikkskåren er mer usikre fordi flere miljødata mangler og dyrevelferd for fetaen ikke er vurdert.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.3.0, environment-recipe@1.1.0 og ethics-recipe@1.1.0 over rettens masse-løste ingredienser (massedekning 100 %: alle sju linjer bærer masse). Helse (51,7; konfidens 84 %) er nutrient profiling per 100 g med 100 av 100 databærende vektpoeng dekket; delskårer: gunstig næringstetthet (bidrag 12,3, vekt 35 %), uheldig næringsbelastning (bidrag 23,5, vekt 35 %), makroprofil/forholdstall (bidrag 10,5, vekt 20 %) og kostråd-samsvar matgruppe (bidrag 5,5, vekt 10 %). Miljø (34,3; konfidens 36 %) er massevektet intensitet med 90 av 90 vektpoeng dekket; delskårer: klimagassutslipp (bidrag 5,6, vekt 28 %), arealbeslag (bidrag 1,1, vekt 17 %), pesticid/økotoksisk belastning (bidrag 7,2, vekt 11 %), vannbruk (bidrag 0,0, vekt 11 %), biodiversitet/avskoging (bidrag 14,6, vekt 22 %) og eutrofiering/forsuring (bidrag 5,8, vekt 11 %). Etikk (42,1; konfidens 27 %) er det geometriske middelet 100 × (Helse/100)^0,50 × (Miljø/100)^0,50; dyrevelferd inngår ikke fordi fetaen mangler kildebelagt velferdsdata. Næringsdata er hentet fra Matvaretabellen for alle sju ingrediensene.
Forbehold: Skårene er beregnet fra rå råvarer. Den ferdige retten kan avvike noe (feta salter, olje tilsettes), men salaten spises i hovedsak urørt. | Miljøskåren har lav confidence (36 %): norsk logistikk, sesong og kjølekjede er ikke vurdert ennå, og gjelder likt for alle oppskrifter. | Dyrevelferd er ikke vurdert: retten inneholder feta (meieri), men det finnes ingen kildebelagt velferdsdata ennå. Etikkskåren er derfor beregnet uten dyrevelferd og er mer usikker (confidence 27 %). | Helseskåren er heuristisk nutrient profiling, ikke en validert medisinsk helsevurdering; terskler er foreløpige og gjelder likt for alle oppskrifter.

Beskjeder fra redaksjonen (forrige vurderingsrunde) – kontroller at de er fulgt:
- Mangler dyrevelferdsdata (linje 2): Feta er laget av saue- og geitemelk. Bruk det kildedyret som har verst velferd for å inne underdrive.
