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
Ovnsbakte poteter med hvitløk (4 porsjoner, 5 ulike ingredienser).

## Evidenspakke
Kilde: Ovnsbakte poteter med hvitløk (src-etisk-mat-egne-oppskrifter).

Skårer:
### health = 67.9/100 (confidence 85 %, health-recipe@1.1.0)
  Rettens helseskår (health-recipe@1.1.0) fra næringsprofil per 100 g (55 av 55 vektpoeng dekket).
  Delskårer: Næringstetthet (bidrag 29.8, vekt 55 %); Uheldig belastning (bidrag 38.1, vekt 45 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene – blant annet pga. vanntap/fettopptak, proteinendringer og stoffer som kan dannes ved steking/grilling. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen.

### environment = 79.4/100 (confidence 71 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 23.8, vekt 28 %); Arealbeslag (bidrag 12.8, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 9.6, vekt 11 %); Vannbruk (bidrag 5.2, vekt 11 %); Biodiversitet og avskoging (bidrag 17.8, vekt 22 %); Eutrofiering og forsuring (bidrag 10.2, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### ethics = 73.4/100 (confidence 78 %, ethics-recipe@1.0.0)
  Rettens etikkskår (ethics-recipe@1.0.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 67.9, vekt 50 %); Miljø (rett) (bidrag 79.4, vekt 50 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,50 × (Miljø/100)^0,50. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Dyrevelferd ikke aktuelt: Retten har ingen animalske ingredienser (med løst masse); dyrevelferd er ikke aktuelt.

Forklaring (kort): Ovnsbakte poteter med hvitløk får god helse- (68/100) og miljøskår (79/100), og en samlet etikkskår på 73/100. Det er en plantebasert rett med vanlige, lite bearbeidede råvarer. Alle mengdene er kjent, så vi har kunnet regne på hele retten – derfor er vi rimelig sikre på tallene.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.1.0, environment-recipe@1.1.0 og ethics-recipe@1.0.0 over rettens masse-løste ingredienser (massedekning 100 %). Helse (67,9; konfidens 85 %) bygger på næringsprofil per 100 g fra Matvaretabellen, med delskårene Næringstetthet (vekt 55 %) og Uheldig belastning (vekt 45 %). Miljø (79,4; konfidens 71 %) er massevektet intensitet fra Poore & Nemecek, AGRIBALYSE og DeDuCE, med delskårene Klima (28 %), Areal (17 %), Biodiversitet (22 %), Pesticider (11 %), Vann (11 %) og Eutrofiering/forsuring (11 %). Etikk (73,4; konfidens 78 %) er det geometriske middelet 100 × (Helse/100)^0,50 × (Miljø/100)^0,50; dyrevelferd er ikke aktuelt siden retten ikke har animalske ingredienser med løst masse. Tallene er uendret fra forrige vurdering; den høyere konfidensen skyldes at formlene (ADR 0096) nå bare måler de delskårene vi faktisk har kilder til.
Forbehold: Skårene er beregnet fra rå råvarer; tilberedning (ovnsbaking) kan endre nærings- og miljøprofilen noe. | Delskårer uten kildegrunnlag for noen oppskrift (helse: matrise/prosessering, biotilgjengelighet, utfallsdata; miljø: norsk logistikk/sesong/kjølekjede) er holdt utenfor formelen og vises som ikke vurdert – de trekker ikke ned sikkerheten. | Miljøtallene bygger på internasjonale LCA-snitt; norsk produksjon kan avvike.
