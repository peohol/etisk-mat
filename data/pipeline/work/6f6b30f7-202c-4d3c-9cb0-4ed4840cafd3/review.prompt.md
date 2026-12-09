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
### health = 78.2/100 (confidence 61 %, health-recipe@1.3.0)
  Rettens helseskår (health-recipe@1.3.0, nutrient profiling + kostråd-matgruppe) fra massevektet næringsprofil per 100 g (100 av 100 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 20.0, vekt 35 %); Uheldig næringsbelastning (bidrag 34.5, vekt 35 %); Makroprofil/forholdstall (bidrag 15.8, vekt 20 %); Kostråd-samsvar (matgruppe) (bidrag 7.9, vekt 10 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 12 av 16 linjer fikk masse; uløste linjer inngår ikke. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 74.4/100 (confidence 46 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 20.8, vekt 28 %); Arealbeslag (bidrag 13.5, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 7.9, vekt 11 %); Vannbruk (bidrag 5.0, vekt 11 %); Biodiversitet og avskoging (bidrag 17.8, vekt 22 %); Eutrofiering og forsuring (bidrag 9.6, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 12 av 16 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 100.0/100 (confidence 75 %, welfare-recipe@2.0.0)
  Rettens dyrevelferd (welfare-recipe@2.0.0): helt plantebasert rett – ingen direkte dyrevelferdsbelastning fra animalske ingredienser, så skåren er en faktisk vurdert 100.
  Delskårer: Plantebasert rett (bidrag 100.0, vekt 100 %)
  Forbehold: Dyrevelferdsskåren uttrykker i hvilken grad retten unngår eller begrenser direkte dyrevelferdsbelastning fra animalske ingredienser. En helt plantebasert rett får 100. Animalske ingredienser trekker ned etter kaloriandel og vurdert produksjonsvelferd (kalorivektet potensmiddel, r = 0,5). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 12 av 16 linjer fikk masse; uløste linjer inngår ikke. | Noen ingredienslinjer kunne ikke løses fullt ut; det senker sikkerheten i den plantebaserte vurderingen.

### ethics = 83.8/100 (confidence 60 %, ethics-recipe@2.0.0)
  Rettens etikkskår (ethics-recipe@2.0.0): vektet geometrisk middel av helse/miljø/dyrevelferd (0,30/0,35/0,35).
  Delskårer: Helse (rett) (bidrag 78.2, vekt 30 %); Miljø (rett) (bidrag 74.4, vekt 35 %); Dyrevelferd (rett) (bidrag 100.0, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 12 av 16 linjer fikk masse; uløste linjer inngår ikke. | Helt plantebasert rett: dyrevelferd = 100, så velferdsleddet i etikkformelen blir 1 (ingen velferds-cap).

Forklaring (kort): Gazpacho får en helseskår på 78/100, en miljøskår på 74/100, en dyrevelferdsskår på 100/100 og en samlet etikkskår på 84/100. Dette er en helt plantebasert, kald grønnsakssuppe, og at den er plantebasert er grunnen til toppskåren på dyrevelferd. Helse- og miljøtallene er middels sikre: 12 av 16 ingredienslinjer fikk en kjent mengde, så tallene bygger på det meste av retten, men ikke alt. Les skårene som gode anslag, ikke eksakte fasit.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.3.0, environment-recipe@1.1.0, welfare-recipe@2.0.0 og ethics-recipe@2.0.0 over rettens masse-løste ingredienser (massedekning 75 %: 12 av 16 linjer fikk masse). Helse (78,2; konfidens 61 %) er massevektet næringsprofil per 100 g (nutrient profiling + kostråd-matgruppe): Gunstig næringstetthet (bidrag 20,0, vekt 35 %), Uheldig næringsbelastning (bidrag 34,5, vekt 35 %), Makroprofil/forholdstall (bidrag 15,8, vekt 20 %) og Kostråd-samsvar (bidrag 7,9, vekt 10 %). Miljø (74,4; konfidens 46 %) er massevektet intensitet (90 av 90 vektpoeng dekket): Klimagassutslipp (20,8, vekt 28 %), Biodiversitet og avskoging (17,8, vekt 22 %), Arealbeslag (13,5, vekt 17 %), Eutrofiering og forsuring (9,6, vekt 11 %), Pesticid- og økotoksisk belastning (7,9, vekt 11 %) og Vannbruk (5,0, vekt 11 %). Dyrevelferd (100,0; konfidens 75 %) er en faktisk vurdert 100 fordi retten er helt plantebasert (Plantebasert rett, bidrag 100,0, vekt 100 %). Etikk (83,8; konfidens 60 %) er det geometriske middelet 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35.
Forbehold: Ufullstendig masse: 12 av 16 ingredienslinjer fikk en løst mengde; uløste linjer inngår ikke, og det senker sikkerheten i helse-, miljø- og velferdstallene. | Helseskåren er beregnet fra rå råvarer. Den ferdig tilberedte retten kan være litt sunnere eller mindre sunn enn de uprosesserte råvarene. | Helsetallet er en heuristisk nutrient profiling med foreløpige terskler, ikke en validert medisinsk helsevurdering. | Miljøtallet mangler foreløpig norsk logistikk, sesong og kjølekjede; disse gjelder likt for alle oppskrifter og trekker ikke ned sikkerheten særskilt. | Dyrevelferdsskåren på 100 gjenspeiler kun at retten er helt plantebasert og dermed unngår direkte dyrevelferdsbelastning.

Beskjeder fra redaksjonen (forrige vurderingsrunde) – kontroller at de er fulgt:
- Uklar/uspesifisert mengde (linje 10): Koriander (gazpacho, linje 9) er merket valgfri og står uten mengde og uten notat. Peders regel (avklaring ca1e3124, 2026-12-09): «Ferske urter uten mengde kan publiseres slik de står … Valgfrie urter uten mengde fjernes.» Linjen er valgfri, så den fjernes. Koriander nevnes også i blender-steget og bør tas ut av steget ved neste stegretting (meldt som oppfølging). Kontroll: Godkjent. Koriander (gazpacho, linje 9) er merket valgfri og står uten mengde og uten notat. Regel ca1e3124 sier at valgfrie urter uten mengde skal fjernes, så det riktige er å fjerne linjen. Ingen tall er satt, og skårene endres ikke. Merk: Det første kokesteget («Kjør … chili, koriander og vann … i en blender») og det samlede steget nevner fortsatt koriander, og forhåndsvisningen viser at stegene ikke endres. Dette må rettes med en egen stegretting (edit_steps) ved neste kjøring, før oppskriften regnes som ferdig.
- Uklar/uspesifisert mengde (linje 12): Nytt forslag etter at koriander ble fjernet (forrige ble utdatert). Salt (gazpacho, linje 11) har notatet «havsalt, etter smak», ikke valgfri. Regel 6b54d4c1 (grants accept_unspecified): linjer «etter smak» kan publiseres uten mengde og regnes ikke med i skårene. Notatet beholdes. Kontroll: Salt (linje 11) er ikke valgfri og har notatet «havsalt, etter smak», som er dekket av avgjort regel 6b54d4c1: linjer merket «etter smak» kan publiseres uten mengde og regnes ikke med i skårene. accept_unspecified er lovlig, ingen tall settes, notatet beholdes, og steget «smak til med salt og pepper» stemmer. Merknad til koordinator: begrunnelsen sier at koriander er fjernet, men linje 9 (koriander, valgfri, uten mengde) står fortsatt i oppskriften slik jeg ser den – den må fjernes etter regel ca1e3124 (valgfrie urter uten mengde fjernes, og steget som nevner koriander rettes). Loff til garnityr (linje 16) står også fortsatt uten mengde.
- Uklar/uspesifisert mengde (linje 13): Nytt forslag etter at koriander ble fjernet (forrige ble utdatert). Pepper (gazpacho, linje 12) har notatet «sort, etter smak», ikke valgfri. Regel 6b54d4c1 (grants accept_unspecified): linjer «etter smak» kan publiseres uten mengde og regnes ikke med i skårene. Notatet beholdes. Kontroll: Pepper (linje 12) er ikke valgfri og har notatet «sort, etter smak», som er dekket av avgjort regel 6b54d4c1: linjer merket «etter smak» kan publiseres uten mengde og regnes ikke med i skårene. accept_unspecified er lovlig, ingen tall settes, notatet beholdes, og steget «smak til med salt og pepper» stemmer. Merknad: koriander (linje 9, valgfri, uten mengde) står fortsatt i oppskriften selv om begrunnelsen sier den er fjernet; den må fjernes etter regel ca1e3124.
