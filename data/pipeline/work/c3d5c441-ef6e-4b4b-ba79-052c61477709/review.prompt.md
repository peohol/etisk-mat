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
Havregrøt (1 porsjoner, 3 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Oat Porridge (src-wikibooks-cookbook).

Skårer:
### health = 76.3/100 (confidence 85 %, health-recipe@1.3.0)
  Rettens helseskår (health-recipe@1.3.0, nutrient profiling + kostråd-matgruppe) fra massevektet næringsprofil per 100 g (100 av 100 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 23.0, vekt 35 %); Uheldig næringsbelastning (bidrag 34.3, vekt 35 %); Makroprofil/forholdstall (bidrag 14.1, vekt 20 %); Kostråd-samsvar (matgruppe) (bidrag 5.0, vekt 10 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 59.1/100 (confidence 40 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 16.6, vekt 28 %); Arealbeslag (bidrag 7.9, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 8.9, vekt 11 %); Vannbruk (bidrag 3.4, vekt 11 %); Biodiversitet og avskoging (bidrag 13.3, vekt 22 %); Eutrofiering og forsuring (bidrag 9.0, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 58.5/100 (confidence 30 %, welfare-recipe@1.1.0)
  Rettens dyrevelferd (welfare-recipe@1.1.0): massevektet over 1 av 1 animalske ingredienser med velferdsdata.
  Delskårer: Melk (bidrag 58.5, vekt 100 %)
  Forbehold: Massevektet welfare@1.0.0 over rettens animalske ingredienser med velferdsdata (intensiv størrelse). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt.

### ethics = 63.6/100 (confidence 45 %, ethics-recipe@1.1.0)
  Rettens etikkskår (ethics-recipe@1.1.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 76.3, vekt 30 %); Miljø (rett) (bidrag 59.1, vekt 35 %); Dyrevelferd (rett) (bidrag 58.5, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt.

Forklaring (kort): Havregrøt er en enkel frokostrett av havregryn kokt i vann og melk. Den får en helseskår på 76/100, en miljøskår på 59/100, en dyrevelferdsskår på 59/100 og en samlet etikkskår på 64/100. Alle ingrediensene har kildebelagt næringsdata, så helsetallet er ganske sikkert. Miljø- og dyrevelferdstallene hviler mest på melken og har lavere sikkerhet.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.3.0, environment-recipe@1.1.0, welfare-recipe@1.1.0 og ethics-recipe@1.1.0 over rettens masse-løste ingredienser (full massedekning). Helse (76,3; konfidens 85 %) bygger på massevektet næringsprofil per 100 g fra Matvaretabellen, med delskårene gunstig næringstetthet (35 %), uheldig næringsbelastning (35 %), makroprofil (20 %) og kostråd-samsvar (10 %). Miljø (59,1; konfidens 40 %) er massevektet intensitet fra Poore & Nemecek m.fl. Dyrevelferd (58,5; konfidens 30 %) kommer fra melken (kumelk-velferd). Etikk (63,6; konfidens 45 %) er det geometriske middelet 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35.
Forbehold: Skårene er beregnet fra rå råvarer; koking kan endre nærings- og miljøprofilen noe. | Miljø- og dyrevelferdstallene har lav til moderat konfidens fordi de i hovedsak hviler på melken. | Toppinger som serveres etter smak (rosiner, sukker, honning e.l.) er ikke tatt med i beregningen.
