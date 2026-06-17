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
Ovnsbakte rotgrønnsaker (4 porsjoner, 7 ulike ingredienser).

## Evidenspakke
Kilde: Ovnsbakte rotgrønnsaker (src-etisk-mat-egne-oppskrifter).

Skårer:
### health = 66.4/100 (confidence 85 %, health-recipe@1.1.0)
  Rettens helseskår (health-recipe@1.1.0) fra næringsprofil per 100 g (55 av 55 vektpoeng dekket).
  Delskårer: Næringstetthet (bidrag 29.6, vekt 55 %); Uheldig belastning (bidrag 36.9, vekt 45 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene – blant annet pga. vanntap/fettopptak, proteinendringer og stoffer som kan dannes ved steking/grilling. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen.

### environment = 81.2/100 (confidence 65 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 24.2, vekt 28 %); Arealbeslag (bidrag 14.0, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 8.5, vekt 11 %); Vannbruk (bidrag 6.3, vekt 11 %); Biodiversitet og avskoging (bidrag 17.8, vekt 22 %); Eutrofiering og forsuring (bidrag 10.4, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### ethics = 73.4/100 (confidence 74 %, ethics-recipe@1.0.0)
  Rettens etikkskår (ethics-recipe@1.0.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 66.4, vekt 50 %); Miljø (rett) (bidrag 81.2, vekt 50 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,50 × (Miljø/100)^0,50. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Dyrevelferd ikke aktuelt: Retten har ingen animalske ingredienser (med løst masse); dyrevelferd er ikke aktuelt.

Forklaring (kort): Ovnsbakte rotgrønnsaker får god helse- (66/100) og miljøskår (81/100), og en samlet etikkskår på 73/100. Det er en plantebasert rett av lite bearbeidede rotgrønnsaker. Alle mengdene er kjent, så vi har regnet på hele retten og er rimelig sikre på tallene.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.1.0, environment-recipe@1.1.0 og ethics-recipe@1.0.0 over rettens masse-løste ingredienser (massedekning 100 %). Helse (66,4; konfidens 85 %) bygger på næringsprofil per 100 g fra Matvaretabellen, med delskårene Næringstetthet (vekt 55 %) og Uheldig belastning (vekt 45 %). Miljø (81,2; konfidens 65 %) er massevektet intensitet fra Poore & Nemecek, AGRIBALYSE og DeDuCE. Etikk (73,4; konfidens 74 %) er det geometriske middelet 100 × (Helse/100)^0,50 × (Miljø/100)^0,50; dyrevelferd er ikke aktuelt siden retten ikke har animalske ingredienser med løst masse. Tallene er uendret fra forrige vurdering; den høyere konfidensen skyldes at formlene (ADR 0096) nå bare måler de delskårene vi faktisk har kilder til.
Forbehold: Skårene er beregnet fra rå råvarer; ovnsbaking kan endre nærings- og miljøprofilen noe. | Delskårer uten kildegrunnlag for noen oppskrift er holdt utenfor formelen og vises som ikke vurdert – de trekker ikke ned sikkerheten. | Miljøtallene bygger på internasjonale LCA-snitt; norsk produksjon kan avvike.
