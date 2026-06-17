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
Bananbrød (10 porsjoner, 9 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Banana Bread I (src-wikibooks-cookbook).

Skårer:
### health = 52.9/100 (confidence 79 %, health-recipe@1.1.0)
  Rettens helseskår (health-recipe@1.1.0) fra næringsprofil per 100 g (55 av 55 vektpoeng dekket).
  Delskårer: Næringstetthet (bidrag 33.5, vekt 55 %); Uheldig belastning (bidrag 19.4, vekt 45 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene – blant annet pga. vanntap/fettopptak, proteinendringer og stoffer som kan dannes ved steking/grilling. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen.

### environment = 72.2/100 (confidence 32 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 21.6, vekt 28 %); Arealbeslag (bidrag 11.6, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 8.9, vekt 11 %); Vannbruk (bidrag 4.2, vekt 11 %); Biodiversitet og avskoging (bidrag 16.0, vekt 22 %); Eutrofiering og forsuring (bidrag 9.8, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 22.4/100 (confidence 11 %, welfare-recipe@1.0.0)
  Rettens dyrevelferd (welfare-recipe@1.0.0): massevektet over 3 animalske ingredienser.
  Delskårer: Smør (bidrag 21.7, vekt 37 %); Egg (bidrag 0.4, vekt 36 %); kjernemelk (bidrag 0.3, vekt 27 %)
  Forbehold: Massevektet welfare@1.0.0 over rettens animalske ingredienser (intensiv størrelse). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt.

### ethics = 43.7/100 (confidence 29 %, ethics-recipe@1.0.0)
  Rettens etikkskår (ethics-recipe@1.0.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 52.9, vekt 30 %); Miljø (rett) (bidrag 72.2, vekt 35 %); Dyrevelferd (rett) (bidrag 22.4, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt.

Forklaring (kort): Bananbrød får en helseskår på 53/100, en miljøskår på 72/100, en dyrevelferdsskår på 22/100 og en samlet etikkskår på 44/100. Alle mengdene er kjent (full massedekning), så helsetallet er rimelig sikkert: det er en søt bakst med sukker og smør, men også banan og mel. Miljøtallet er middels sikkert, og dyrevelferdstallet hviler på svært tynt grunnlag – vi mangler norske velferdsdata for smør, egg og kjernemelk, så den skåren bør leses som et foreløpig anslag.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.1.0, environment-recipe@1.1.0, welfare-recipe@1.0.0 og ethics-recipe@1.0.0 over rettens masse-løste ingredienser (massedekning 100 %). Helse (52,9; konfidens 79 %) bygger på næringsprofil per 100 g fra Matvaretabellen: Næringstetthet (bidrag 33,5, vekt 55 %) og Uheldig belastning (bidrag 19,4, vekt 45 %) – sukker og smør trekker ned. Miljø (72,2; konfidens 32 %) er massevektet intensitet; banan (P&N Bananas), smør, hvetemel og natron er mappet, mens sukker, egg, kjernemelk og vaniljeekstrakt mangler miljømapping. Dyrevelferd (22,4; konfidens 11 %) er massevektet over smør, egg og kjernemelk, men uten norsk velferdsbevis faller den til intensiv-antakelse – derav den svært lave konfidensen. Etikk (43,7; konfidens 29 %) er det geometriske middelet 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35.
Forbehold: Dyrevelferdsskåren (22/100) har bare 11 % konfidens fordi smør, egg og kjernemelk mangler norsk velferdsbevis; den bør leses som foreløpig / ikke vurdert. | Sukker, egg, kjernemelk og vaniljeekstrakt mangler miljømapping (Poore & Nemecek), så miljøskåren bygger på et utvalg av råvarene. | kjernemelk og vaniljeekstrakt er nye ingrediensutkast uten kildebelagt nærings-/miljødata. | Skårene er beregnet fra rå råvarer; steking endrer nærings- og miljøprofilen noe.
