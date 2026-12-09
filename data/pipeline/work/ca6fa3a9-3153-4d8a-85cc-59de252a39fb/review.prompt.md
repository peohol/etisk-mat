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
Rød linsesuppe (4 porsjoner, 7 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Red Lentil Soup (src-wikibooks-cookbook).

Skårer:
### health = 85.0/100 (confidence 73 %, health-recipe@1.3.0)
  Rettens helseskår (health-recipe@1.3.0, nutrient profiling + kostråd-matgruppe) fra massevektet næringsprofil per 100 g (100 av 100 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 26.8, vekt 35 %); Uheldig næringsbelastning (bidrag 34.8, vekt 35 %); Makroprofil/forholdstall (bidrag 17.4, vekt 20 %); Kostråd-samsvar (matgruppe) (bidrag 6.1, vekt 10 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 6 av 7 linjer fikk masse; uløste linjer inngår ikke. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 66.6/100 (confidence 20 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 21.4, vekt 28 %); Arealbeslag (bidrag 8.4, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 6.0, vekt 11 %); Vannbruk (bidrag 3.6, vekt 11 %); Biodiversitet og avskoging (bidrag 17.8, vekt 22 %); Eutrofiering og forsuring (bidrag 9.3, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 6 av 7 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 100.0/100 (confidence 86 %, welfare-recipe@2.0.0)
  Rettens dyrevelferd (welfare-recipe@2.0.0): helt plantebasert rett – ingen direkte dyrevelferdsbelastning fra animalske ingredienser, så skåren er en faktisk vurdert 100.
  Delskårer: Plantebasert rett (bidrag 100.0, vekt 100 %)
  Forbehold: Dyrevelferdsskåren uttrykker i hvilken grad retten unngår eller begrenser direkte dyrevelferdsbelastning fra animalske ingredienser. En helt plantebasert rett får 100. Animalske ingredienser trekker ned etter kaloriandel og vurdert produksjonsvelferd (kalorivektet potensmiddel, r = 0,5). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 6 av 7 linjer fikk masse; uløste linjer inngår ikke. | Noen ingredienslinjer kunne ikke løses fullt ut; det senker sikkerheten i den plantebaserte vurderingen.

### ethics = 82.6/100 (confidence 49 %, ethics-recipe@2.0.0)
  Rettens etikkskår (ethics-recipe@2.0.0): vektet geometrisk middel av helse/miljø/dyrevelferd (0,30/0,35/0,35).
  Delskårer: Helse (rett) (bidrag 85.0, vekt 30 %); Miljø (rett) (bidrag 66.6, vekt 35 %); Dyrevelferd (rett) (bidrag 100.0, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 6 av 7 linjer fikk masse; uløste linjer inngår ikke. | Helt plantebasert rett: dyrevelferd = 100, så velferdsleddet i etikkformelen blir 1 (ingen velferds-cap).

Forklaring (kort): Rød linsesuppe er en helt plantebasert rett. Den får høy helseskår (85/100), middels miljøskår (67/100), full score på dyrevelferd (100/100) fordi den ikke bruker animalske råvarer, og en samlet etikkskår på 83/100. Én av ingrediensene mangler mengde, så vi fikk regnet ut rundt 86 % av rettens vekt. Miljøtallet er spesielt usikkert (konfidens 20 %).
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.3.0, environment-recipe@1.1.0, welfare-recipe@2.0.0 og ethics-recipe@2.0.0 over rettens masse-løste ingredienser (6 av 7 linjer fikk masse). Helse (85,0; konfidens 73 %) bygger på massevektet næringsprofil per 100 g med delskårene Gunstig næringstetthet (vekt 35 %), Uheldig næringsbelastning (vekt 35 %), Makroprofil/forholdstall (vekt 20 %) og Kostråd-samsvar matgruppe (vekt 10 %). Miljø (66,6; konfidens 20 %) er massevektet intensitet med delskårene Klimagassutslipp (28 %), Arealbeslag (17 %), Biodiversitet og avskoging (22 %), Pesticid-/økotoksisk belastning (11 %), Vannbruk (11 %) og Eutrofiering/forsuring (11 %). Dyrevelferd (100,0; konfidens 86 %) er en faktisk vurdert 100 fordi retten er helt plantebasert. Etikk (82,6; konfidens 49 %) er det geometriske middelet 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35; siden dyrevelferd = 100 blir velferdsleddet 1 (ingen velferds-cap). Tall og delskårer er uendret fra skåringssteget; forklaringen legger ikke til nye vurderinger.
Forbehold: Skårene er beregnet fra rå råvarer; den ferdige retten kan avvike noe fra de uprosesserte råvarene. | Ufullstendig masse: 6 av 7 ingredienslinjer fikk masse, og den uløste linjen inngår ikke i beregningen. Miljøskåren har lav konfidens (20 %). | Helsevurderingen er heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering, og tersklene er foreløpige. | Delskårer uten kildegrunnlag for noen oppskrift (helse: matrise/prosessering, biotilgjengelighet, utfallsdata; miljø: norsk logistikk, sesong og kjølekjede) er holdt utenfor og vises som ikke vurdert – de trekker ikke ned sikkerheten.

Beskjeder fra redaksjonen (forrige vurderingsrunde) – kontroller at de er fulgt:
- Mengde i fritekstnotat (linje 1): Linjen har allerede 2 ss i de strukturerte feltene (tolket fra kildens «1–2 tbsp»), og notatet «1–2 ss» gjentar bare mengden. Beholder 2 ss (øvre verdi i kildens intervall, som pipelinen allerede valgte og kryssjekket) og fjerner mengdenotatet, slik at mengden bare står i de strukturerte feltene. Ingen ny tallverdi. Kontroll: Linjen har allerede 2 ss i de strukturerte feltene, og 2 står i linjens egen tekst («1–2 ss», kildens intervall). Forslaget innfører ingen ny tallverdi, men fjerner bare mengdenotatet slik at mengden står ett sted. Endringen er minimal og riktig for problemet.
