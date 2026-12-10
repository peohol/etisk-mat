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
Gazpacho (4 porsjoner, 12 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Gazpacho (src-wikibooks-cookbook).

Skårer:
### health = 77.3/100 (confidence 66 %, health-recipe@1.3.0)
  Rettens helseskår (health-recipe@1.3.0, nutrient profiling + kostråd-matgruppe) fra massevektet næringsprofil per 100 g (100 av 100 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 19.3, vekt 35 %); Uheldig næringsbelastning (bidrag 33.6, vekt 35 %); Makroprofil/forholdstall (bidrag 16.8, vekt 20 %); Kostråd-samsvar (matgruppe) (bidrag 7.6, vekt 10 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 13 av 16 linjer fikk masse; uløste linjer inngår ikke. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 73.3/100 (confidence 47 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 20.7, vekt 28 %); Arealbeslag (bidrag 13.0, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 7.9, vekt 11 %); Vannbruk (bidrag 4.4, vekt 11 %); Biodiversitet og avskoging (bidrag 17.8, vekt 22 %); Eutrofiering og forsuring (bidrag 9.6, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 13 av 16 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 100.0/100 (confidence 81 %, welfare-recipe@2.0.0)
  Rettens dyrevelferd (welfare-recipe@2.0.0): helt plantebasert rett – ingen direkte dyrevelferdsbelastning fra animalske ingredienser, så skåren er en faktisk vurdert 100.
  Delskårer: Plantebasert rett (bidrag 100.0, vekt 100 %)
  Forbehold: Dyrevelferdsskåren uttrykker i hvilken grad retten unngår eller begrenser direkte dyrevelferdsbelastning fra animalske ingredienser. En helt plantebasert rett får 100. Animalske ingredienser trekker ned etter kaloriandel og vurdert produksjonsvelferd (kalorivektet potensmiddel, r = 0,5). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 13 av 16 linjer fikk masse; uløste linjer inngår ikke. | Noen ingredienslinjer kunne ikke løses fullt ut; det senker sikkerheten i den plantebaserte vurderingen.

### ethics = 83.0/100 (confidence 63 %, ethics-recipe@2.0.0)
  Rettens etikkskår (ethics-recipe@2.0.0): vektet geometrisk middel av helse/miljø/dyrevelferd (0,30/0,35/0,35).
  Delskårer: Helse (rett) (bidrag 77.3, vekt 30 %); Miljø (rett) (bidrag 73.3, vekt 35 %); Dyrevelferd (rett) (bidrag 100.0, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 13 av 16 linjer fikk masse; uløste linjer inngår ikke. | Helt plantebasert rett: dyrevelferd = 100, så velferdsleddet i etikkformelen blir 1 (ingen velferds-cap).

Forklaring (kort): Gazpacho er en kald, helt plantebasert suppe av tomat, grønn paprika, agurk, løk, hvitløk og litt loff, smaksatt med olivenolje, vineddik og chili. Den får en helseskår på 77/100, en miljøskår på 73/100, full dyrevelferdsskår (100/100) fordi den ikke inneholder animalske ingredienser, og en samlet etikkskår på 83/100. Grønnsakene gir mye væske og vitaminer, mens salt og pepper ikke er tallfestet og dermed ikke teller med.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.3.0, environment-recipe@1.1.0, welfare-recipe@2.0.0 og ethics-recipe@2.0.0 over rettens masse-løste ingredienser (13 av 16 linjer fikk masse; massedekning 81 %). Helse (77,3; konfidens 66 %) bygger på massevektet næringsprofil per 100 g fra Matvaretabellen, med delskårer gunstig næringstetthet (35 %), uheldig næringsbelastning (35 %), makroprofil (20 %) og kostråd-samsvar (10 %). Miljø (73,3; konfidens 47 %) er massevektet intensitet fra Poore & Nemecek m.fl. (klimagass, areal, pesticid/økotoksisitet, vann, biodiversitet, eutrofiering/forsuring); den lave confidencen gjenspeiler at flere linjer ikke er fullt løst. Dyrevelferd (100; konfidens 81 %) er en faktisk vurdert 100 fordi retten er helt plantebasert. Etikk (83,0; konfidens 63 %) er 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35; med dyrevelferd = 100 blir velferdsleddet 1.
Forbehold: Skårene er beregnet fra rå råvarer; den ferdige retten kan avvike noe. | Salt og pepper er oppgitt uten mengde og inngår ikke i beregningen. | 13 av 16 ingredienslinjer fikk masse; de uløste linjene inngår ikke, og det senker confidence (særlig for miljøskåren). | Helsevurderingen er heuristisk nutrient profiling, ikke en validert medisinsk vurdering; tersklene er foreløpige. | Miljøskåren mangler ennå norsk logistikk, sesong og kjølekjede (gjelder alle oppskrifter likt).

Beskjeder fra redaksjonen (forrige vurderingsrunde) – kontroller at de er fulgt:
- Uklar/uspesifisert mengde (linje 16): Loff til garnityr (brødterninger) i gazpacho, linje 15, 4 porsjoner. Regel de91d7cf (svar 1, tillatelse standard_portion): én kildebelagt standardporsjon per person, regnet ut av koden fra Matvaretabellen (loff 40 g per skive × 4). Tallet er kodens utregning, ikke et anslag. Kontroll: Godkjent. Linje 15 (loff i seksjonen Garnityr, brødterninger, uten mengde) er nettopp tilfellet avgjort regel de91d7cf nevner (gazpacho, loff til garnityr), med valg 1 og tillatelse standard_portion, og loff er med i regelens scope. Tallet er ikke satt etter skjønn: payload.standardPortion er kodens utregning, 40 g per skive × 4 porsjoner = 160 g. Porsjonsvekten stemmer med beviset «Standardvekt per skive 40 g» fra Matvaretabellen (05.060 «Loff, fint brød (0-25 %), kjøpt»), og oppskriften har servings = 4. Forhåndsvisningen endrer bare linje 15. Loffen til selve suppen (linje 0, 50 g) berøres ikke.
