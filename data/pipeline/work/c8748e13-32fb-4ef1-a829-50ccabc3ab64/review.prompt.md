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
Potetmos (4 porsjoner, 3 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Mashed Potatoes (src-wikibooks-cookbook).

Skårer:
### health = 71.0/100 (confidence 85 %, health-recipe@1.1.0)
  Rettens helseskår (health-recipe@1.1.0) fra næringsprofil per 100 g (55 av 55 vektpoeng dekket).
  Delskårer: Næringstetthet (bidrag 29.6, vekt 55 %); Uheldig belastning (bidrag 41.4, vekt 45 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene – blant annet pga. vanntap/fettopptak, proteinendringer og stoffer som kan dannes ved steking/grilling. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen.

### environment = 83.1/100 (confidence 67 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 24.3, vekt 28 %); Arealbeslag (bidrag 13.8, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 9.9, vekt 11 %); Vannbruk (bidrag 7.4, vekt 11 %); Biodiversitet og avskoging (bidrag 17.4, vekt 22 %); Eutrofiering og forsuring (bidrag 10.3, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 58.5/100 (confidence 30 %, welfare-recipe@1.0.0)
  Rettens dyrevelferd (welfare-recipe@1.0.0): massevektet over 2 animalske ingredienser.
  Delskårer: Smør (bidrag 28.7, vekt 49 %); Melk (bidrag 29.8, vekt 51 %)
  Forbehold: Massevektet welfare@1.0.0 over rettens animalske ingredienser (intensiv størrelse). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt.

### ethics = 70.1/100 (confidence 54 %, ethics-recipe@1.0.0)
  Rettens etikkskår (ethics-recipe@1.0.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 71.0, vekt 30 %); Miljø (rett) (bidrag 83.1, vekt 35 %); Dyrevelferd (rett) (bidrag 58.5, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt.

Forklaring (kort): Potetmos får en helseskår på 71/100, en miljøskår på 83/100, en dyrevelferdsskår på 59/100 og en samlet etikkskår på 70/100. Alle mengdene er kjent (full massedekning) og kildebelagt på næring, så helse- og miljøtallene er rimelig sikre. Det er en enkel, plantebasert-tung rett (mest potet) med litt smør og melk. Dyrevelferdstallet er mindre sikkert fordi vi mangler norske velferdsdata for meieriet.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.1.0, environment-recipe@1.1.0, welfare-recipe@1.0.0 og ethics-recipe@1.0.0 over rettens masse-løste ingredienser (massedekning 100 %). Helse (71,0; konfidens 85 %): Næringstetthet (bidrag 29,6) og Uheldig belastning (bidrag 41,4), full næringsdekning (3/3). Miljø (83,1; konfidens 67 %) er massevektet intensitet; potet (P&N Potatoes) og melk (P&N Milk) er mappet, smør mangler P&N. Dyrevelferd (58,5; konfidens 30 %) er massevektet over smør og melk uten norsk velferdsbevis. Etikk (70,1; konfidens 54 %) er 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35.
Forbehold: Mengdene er skalert fra kildens forhold (½ oz smør og 1 ss melk per pund potet) til 800 g potet; potet dominerer massen uansett valgt basismengde. | Smør mangler P&N-miljømapping; potet og melk er mappet. | Dyrevelferd (59/100, 30 %) bygger på smør og melk uten norsk velferdsbevis og bør leses som foreløpig. | Skårene er beregnet fra rå råvarer; koking endrer profilen lite for potet.
