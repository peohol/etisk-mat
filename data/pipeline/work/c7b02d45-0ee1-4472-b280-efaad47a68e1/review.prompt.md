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
Pico de gallo (6 porsjoner, 9 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Pico de Gallo (src-wikibooks-cookbook).

Skårer:
### health = 65.1/100 (confidence 47 %, health-recipe@1.1.0)
  Rettens helseskår (health-recipe@1.1.0) fra næringsprofil per 100 g (55 av 55 vektpoeng dekket).
  Delskårer: Næringstetthet (bidrag 27.8, vekt 55 %); Uheldig belastning (bidrag 37.3, vekt 45 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene – blant annet pga. vanntap/fettopptak, proteinendringer og stoffer som kan dannes ved steking/grilling. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 5 av 9 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen.

### environment = 78.7/100 (confidence 55 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 19.9, vekt 28 %); Arealbeslag (bidrag 14.6, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 10.0, vekt 11 %); Vannbruk (bidrag 6.9, vekt 11 %); Biodiversitet og avskoging (bidrag 17.8, vekt 22 %); Eutrofiering og forsuring (bidrag 9.5, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 5 av 9 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### ethics = 71.5/100 (confidence 51 %, ethics-recipe@1.0.0)
  Rettens etikkskår (ethics-recipe@1.0.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 65.1, vekt 50 %); Miljø (rett) (bidrag 78.7, vekt 50 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,50 × (Miljø/100)^0,50. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 5 av 9 linjer fikk masse; uløste linjer inngår ikke. | Dyrevelferd ikke aktuelt: Retten har ingen animalske ingredienser (med løst masse); dyrevelferd er ikke aktuelt.

Forklaring (kort): Pico de gallo er en frisk, plantebasert salsa og får en helseskår på 65/100, en miljøskår på 79/100 og en samlet etikkskår på 72/100. Tomat og løk – som utgjør størstedelen av retten – er kildebelagt på både næring og miljø, så særlig miljøtallet står på rimelig grunnlag. De små mengdene krydder, lime og chili er oppgitt i skjeer og inngår ikke i massen, så samlet sikkerhet er moderat.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.1.0, environment-recipe@1.1.0 og ethics-recipe@1.0.0 over rettens masse-løste ingredienser (massedekning 56 %: tomat 360 g og løk 80 g bærer massen). Helse (65,1; konfidens 47 %): Næringstetthet (bidrag 27,8, vekt 55 %) og Uheldig belastning (bidrag 37,3, vekt 45 %). Miljø (78,7; konfidens 55 %) er massevektet intensitet med tomat (P&N Tomatoes) og løk (P&N Onions & Leeks) mappet: Klima 19,9, Areal 14,6, Pesticider 10,0, Vann 6,9, Biodiversitet 17,8, Eutrofiering/forsuring 9,5. Etikk (71,5; konfidens 51 %) er det geometriske middelet 100 × (Helse/100)^0,50 × (Miljø/100)^0,50; dyrevelferd er ikke aktuelt (ingen animalske ingredienser med løst masse).
Forbehold: Massedekning 56 %: koriander, salt, lime, pepper og jalapeño er oppgitt i ts/ss uten tetthet og bidrar ikke til massen; tomat og løk dominerer likevel retten. | chilisaus er et nytt ingrediensutkast uten kildebelagt nærings-/miljødata, og er valgfri. | Skårene er beregnet fra rå råvarer; retten serveres rå, så tilberedning endrer lite.
