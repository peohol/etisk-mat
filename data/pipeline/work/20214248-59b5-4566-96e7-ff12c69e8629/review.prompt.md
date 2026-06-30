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
Gulrotsuppe (4 porsjoner, 8 ulike ingredienser).

## Evidenspakke
Kilde: Gulrotsuppe (src-admin-manual-entry).

Skårer:
### health = 66.0/100 (confidence 85 %, health-recipe@1.3.0)
  Rettens helseskår (health-recipe@1.3.0, nutrient profiling + kostråd-matgruppe) fra massevektet næringsprofil per 100 g (100 av 100 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 18.0, vekt 35 %); Uheldig næringsbelastning (bidrag 31.2, vekt 35 %); Makroprofil/forholdstall (bidrag 10.1, vekt 20 %); Kostråd-samsvar (matgruppe) (bidrag 6.6, vekt 10 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 76.1/100 (confidence 37 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 22.3, vekt 28 %); Arealbeslag (bidrag 12.3, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 8.5, vekt 11 %); Vannbruk (bidrag 6.0, vekt 11 %); Biodiversitet og avskoging (bidrag 16.8, vekt 22 %); Eutrofiering og forsuring (bidrag 10.1, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 1.0/100 (confidence 0 %, welfare-recipe@1.0.0)
  Rettens dyrevelferd (welfare-recipe@1.0.0): massevektet over 1 animalske ingredienser.
  Delskårer: Matfløte (bidrag 1.0, vekt 100 %)
  Forbehold: Massevektet welfare@1.0.0 over rettens animalske ingredienser (intensiv størrelse). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt.

### ethics = 16.0/100 (confidence 0 %, ethics-recipe@1.0.2)
  Rettens etikkskår (ethics-recipe@1.0.2): geometrisk middel av rettens delskårer, med cap.
  Delskårer: Helse (rett) (bidrag 66.0, vekt 30 %); Miljø (rett) (bidrag 76.1, vekt 35 %); Dyrevelferd (rett) (bidrag 1.0, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Cap utløst: Dyrevelferd 1.0 < 20 → tak 25.

Forklaring (kort): Gulrotsuppe får god helseskår (66/100) og god miljøskår (76/100), men svært lav dyrevelferd- og etikkskår (1/100 og 16/100). Det skyldes at matfløte er en animalsk ingrediens uten bekreftet norsk velferdsvurdering ennå. Etikkskåren er satt til maks 25 fordi dyrevelferdsskåren er under grenseverdien.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.3.0, environment-recipe@1.1.0, welfare-recipe@1.0.0 og ethics-recipe@1.0.2 over rettens masse-løste ingredienser (massedekning 100 %). Helse (66,0; konfidens 85 %) bygger på næringsprofil per 100 g fra Matvaretabellen: delskårene Gunstig næringstetthet (bidrag 18,0, vekt 35 %), Uheldig næringsbelastning (bidrag 31,2, vekt 35 %), Makroprofil (bidrag 10,1, vekt 20 %) og Kostråd-samsvar matgruppe (bidrag 6,6, vekt 10 %). Miljø (76,1; konfidens 37 %) er massevektet over seks dimensjoner: klimagass, arealbeslag, pesticid/øko, vann, biodiversitet og eutrofiering. Dyrevelferd (1,0; konfidens 0 %) er massevektet over 1 animalsk ingrediens (matfløte, 100 % vekt); norsk velferdsstatus er ennå ikke bekreftet via acquire-welfare. Etikk (16,0; konfidens 0 %) beregnet med formelen 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35; cap utløst fordi Dyrevelferd 1,0 < 20 → tak 25.
Forbehold: Dyrevelferd for matfløte er ennå ikke bekreftet – norsk meieri-vurdering mangler. Skåren er foreløpig 1/100 med konfidens 0 %. | Etikk-takregelen gir maks 25 poeng når én av dimensjonene er under 20 – etikkskåren reflekterer ikke helse og miljø alene. | Skårene er beregnet fra rå råvarer; tilberedning (koking, smelting) kan endre næringsprofilen noe. | Miljøsikkerhet (37 %) er lavere enn helsesikkerhet fordi noen LCA-data for meieriprodukter er internasjonale snitt.
