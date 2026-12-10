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
### health = 85.5/100 (confidence 81 %, health-recipe@1.3.0)
  Rettens helseskår (health-recipe@1.3.0, nutrient profiling + kostråd-matgruppe) fra massevektet næringsprofil per 100 g (100 av 100 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 29.1, vekt 35 %); Uheldig næringsbelastning (bidrag 30.3, vekt 35 %); Makroprofil/forholdstall (bidrag 18.6, vekt 20 %); Kostråd-samsvar (matgruppe) (bidrag 7.5, vekt 10 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 66.5/100 (confidence 60 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 19.9, vekt 28 %); Arealbeslag (bidrag 7.6, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 9.6, vekt 11 %); Vannbruk (bidrag 2.9, vekt 11 %); Biodiversitet og avskoging (bidrag 17.8, vekt 22 %); Eutrofiering og forsuring (bidrag 8.8, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 100.0/100 (confidence 100 %, welfare-recipe@2.0.0)
  Rettens dyrevelferd (welfare-recipe@2.0.0): helt plantebasert rett – ingen direkte dyrevelferdsbelastning fra animalske ingredienser, så skåren er en faktisk vurdert 100.
  Delskårer: Plantebasert rett (bidrag 100.0, vekt 100 %)
  Forbehold: Dyrevelferdsskåren uttrykker i hvilken grad retten unngår eller begrenser direkte dyrevelferdsbelastning fra animalske ingredienser. En helt plantebasert rett får 100. Animalske ingredienser trekker ned etter kaloriandel og vurdert produksjonsvelferd (kalorivektet potensmiddel, r = 0,5). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt.

### ethics = 82.7/100 (confidence 79 %, ethics-recipe@2.0.0)
  Rettens etikkskår (ethics-recipe@2.0.0): vektet geometrisk middel av helse/miljø/dyrevelferd (0,30/0,35/0,35).
  Delskårer: Helse (rett) (bidrag 85.5, vekt 30 %); Miljø (rett) (bidrag 66.5, vekt 35 %); Dyrevelferd (rett) (bidrag 100.0, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Helt plantebasert rett: dyrevelferd = 100, så velferdsleddet i etikkformelen blir 1 (ingen velferds-cap).

Forklaring (kort): Falafel er en helt plantebasert rett av kikerter, løk, hvitløk, persille og krydder som formes til baller og stekes i olje. Den får en helseskår på 86/100, en miljøskår på 66/100, full dyrevelferdsskår (100/100) fordi den ikke inneholder animalske ingredienser, og en samlet etikkskår på 83/100. Kikerter og grønnsaker gir en god næringsprofil. Skårene er regnet ut fra de rå råvarene, så den ferdig stekte retten kan være litt fetere enn tallene viser fordi den tar opp olje under steking.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.3.0, environment-recipe@1.1.0, welfare-recipe@2.0.0 og ethics-recipe@2.0.0 over rettens masse-løste ingredienser (massedekning 100 %). Helse (85,5; konfidens 81 %) bygger på massevektet næringsprofil per 100 g med delskårer gunstig næringstetthet (bidrag 29,1, vekt 35 %), uheldig næringsbelastning (bidrag 30,3, vekt 35 %), makroprofil/forholdstall (bidrag 18,6, vekt 20 %) og kostråd-samsvar for matgruppe (bidrag 7,5, vekt 10 %). Miljø (66,5; konfidens 60 %) er massevektet intensitet med klimagassutslipp (bidrag 19,9, vekt 28 %), arealbeslag (bidrag 7,6, vekt 17 %), pesticid-/økotoksisk belastning (bidrag 9,6, vekt 11 %), vannbruk (bidrag 2,9, vekt 11 %), biodiversitet og avskoging (bidrag 17,8, vekt 22 %) og eutrofiering/forsuring (bidrag 8,8, vekt 11 %). Dyrevelferd (100; konfidens 100 %) er en faktisk vurdert 100 fordi retten er helt plantebasert. Etikk (82,7; konfidens 79 %) er det vektede geometriske middelet 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35; med dyrevelferd = 100 blir velferdsleddet 1.
Forbehold: Skårene er beregnet fra rå råvarer. Den ferdig stekte retten kan avvike fra tallene på grunn av vanntap, fettopptak fra stekeoljen og stoffer som dannes ved steking. | Helsevurderingen er heuristisk nutrient profiling, ikke en validert medisinsk vurdering; tersklene er foreløpige. | Miljøskåren mangler ennå norsk logistikk, sesong og kjølekjede (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten).

Beskjeder fra redaksjonen (forrige vurderingsrunde) – kontroller at de er fulgt:
- Uklar/uspesifisert mengde (linje 10): Kilden oppgir ½ cup olje (solsikke- eller maisolje) til steking i en middels stekepanne, ikke frityr. ½ US cup = 118 ml. Det utregnede opptaket på 173 g var mer enn all oljen i oppskriften og er erstattet med kildens mengde. Oppskriften er pannestekt, ikke frityrstekt.
