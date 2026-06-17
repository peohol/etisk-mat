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
Guacamole (6 porsjoner, 9 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Guacamole I (src-wikibooks-cookbook).

Skårer:
### health = 64.7/100 (confidence 43 %, health-recipe@1.1.0)
  Rettens helseskår (health-recipe@1.1.0) fra næringsprofil per 100 g (55 av 55 vektpoeng dekket).
  Delskårer: Næringstetthet (bidrag 32.1, vekt 55 %); Uheldig belastning (bidrag 32.7, vekt 45 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene – blant annet pga. vanntap/fettopptak, proteinendringer og stoffer som kan dannes ved steking/grilling. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 5 av 10 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen.

### environment = 47.7/100 (confidence 2 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 12.9, vekt 28 %); Arealbeslag (bidrag 3.9, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 5.7, vekt 11 %); Vannbruk (bidrag 0.0, vekt 11 %); Biodiversitet og avskoging (bidrag 17.8, vekt 22 %); Eutrofiering og forsuring (bidrag 7.4, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 5 av 10 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### ethics = 55.5/100 (confidence 8 %, ethics-recipe@1.0.0)
  Rettens etikkskår (ethics-recipe@1.0.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 64.7, vekt 50 %); Miljø (rett) (bidrag 47.7, vekt 50 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,50 × (Miljø/100)^0,50. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 5 av 10 linjer fikk masse; uløste linjer inngår ikke. | Dyrevelferd ikke aktuelt: Retten har ingen animalske ingredienser (med løst masse); dyrevelferd er ikke aktuelt.

Forklaring (kort): Guacamole er en plantebasert avokadodipp og får en helseskår på 65/100, en miljøskår på 48/100 og en samlet etikkskår på 56/100. Tallene er foreløpige: vi klarte bare å regne ut masse for omtrent halvparten av ingredienslinjene (resten er oppgitt i skjeer eller uten mengde), og vi mangler miljødata for hovedråvarene avokado og chili. Helsetallet er moderat sikkert, mens miljø- og etikktallet hviler på svært tynt grunnlag og bør leses som et tidlig anslag.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.1.0, environment-recipe@1.1.0 og ethics-recipe@1.0.0 over rettens masse-løste ingredienser (massedekning 50 %: 5 av 10 linjer fikk masse). Helse (64,7; konfidens 43 %) bygger på næringsprofil per 100 g fra Matvaretabellen, med delskårene Næringstetthet (vekt 55 %) og Uheldig belastning (vekt 45 %). Miljø (47,7; konfidens 2 %) er massevektet intensitet, men avokado, jalapeño og koriander mangler Poore & Nemecek-mapping, så miljøtallet hviler på nesten ingen kildebelagt masse – derav den svært lave konfidensen. Etikk (55,5; konfidens 8 %) er det geometriske middelet 100 × (Helse/100)^0,50 × (Miljø/100)^0,50; dyrevelferd er ikke aktuelt siden retten ikke har animalske ingredienser med løst masse. Uløste linjer (olje, salt, hvitløk og pepper oppgitt i ts/ss uten tetthet, samt pico de gallo og limesaft uten kildebelagt næring/miljø) inngår ikke i beregningen.
Forbehold: Massedekning er bare 50 %; mengder oppgitt i teskje/spiseskje uten tetthet og uspesifiserte mengder inngår ikke, så tallene er grovt estimert. | Avokado, jalapeño og koriander mangler miljømapping (Poore & Nemecek), så miljø- og dermed etikkskåren har svært lav konfidens og vises som foreløpig. | pico de gallo og limesaft er nye ingrediensutkast uten kildebelagt nærings- eller miljødata. | Skårene er beregnet fra rå råvarer; tilberedning kan endre nærings- og miljøprofilen noe.
