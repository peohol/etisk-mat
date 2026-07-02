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
Gazpacho (4 porsjoner, 13 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Gazpacho (src-wikibooks-cookbook).

Skårer:
### health = 78.2/100 (confidence 57 %, health-recipe@1.3.0)
  Rettens helseskår (health-recipe@1.3.0, nutrient profiling + kostråd-matgruppe) fra massevektet næringsprofil per 100 g (100 av 100 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 20.0, vekt 35 %); Uheldig næringsbelastning (bidrag 34.5, vekt 35 %); Makroprofil/forholdstall (bidrag 15.8, vekt 20 %); Kostråd-samsvar (matgruppe) (bidrag 7.9, vekt 10 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 12 av 17 linjer fikk masse; uløste linjer inngår ikke. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 74.4/100 (confidence 46 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 20.8, vekt 28 %); Arealbeslag (bidrag 13.5, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 7.9, vekt 11 %); Vannbruk (bidrag 5.0, vekt 11 %); Biodiversitet og avskoging (bidrag 17.8, vekt 22 %); Eutrofiering og forsuring (bidrag 9.6, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 12 av 17 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### ethics = 76.3/100 (confidence 52 %, ethics-recipe@1.1.0)
  Rettens etikkskår (ethics-recipe@1.1.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 78.2, vekt 50 %); Miljø (rett) (bidrag 74.4, vekt 50 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,50 × (Miljø/100)^0,50. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 12 av 17 linjer fikk masse; uløste linjer inngår ikke. | Dyrevelferd ikke aktuelt: Retten har ingen animalske ingredienser (med løst masse); dyrevelferd er ikke aktuelt.

Forklaring (kort): Gazpacho er en kald, rå spansk grønnsakssuppe av tomat, paprika og agurk. Den får en helseskår på 78/100, en miljøskår på 74/100 og en samlet etikkskår på 76/100. Retten er helt plantebasert, så dyrevelferd er ikke relevant. Næringstallene er kildebelagte for nesten alle ingrediensene (chilipepperen mangler egen næringskilde), og tallene har middels sikkerhet.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.3.0, environment-recipe@1.1.0 og ethics-recipe@1.1.0 over rettens masse-løste ingredienser. Helse (78,2; konfidens 57 %) bygger på massevektet næringsprofil per 100 g fra Matvaretabellen; grønn paprika ble hentet inn som egen variant (ing-mvt-paprika-gronn) i denne kjøringen, og vineddik-utkastet låner næring deklarativt fra eplecidereddik (ADR 0130). Miljø (74,4; konfidens 46 %) er massevektet intensitet fra Poore & Nemecek. Etikk (76,3; konfidens 52 %) er geometrisk middel av helse og miljø; retten har ingen animalske ingredienser, så dyrevelferd inngår ikke.
Forbehold: Chilipepperen (valgfri, uspesifisert mengde) mangler egen næringskilde og bidrar ikke i beregningen. | Vineddikens næringsdata er et deklarativt lån fra eplecidereddik – ernæringsmessig nær identisk eddik, merket med egen sporbarhet. | Koriander, salt, pepper og brød til garnityr doseres etter smak og er ikke med i masseberegningen. | Skårene er beregnet fra rå råvarer – for denne retten er det også slik den spises (kald og rå).
