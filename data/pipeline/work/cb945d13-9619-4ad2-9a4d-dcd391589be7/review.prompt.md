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
Amerikanske pannekaker (4 porsjoner, 6 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Pancakes (North American) (src-wikibooks-cookbook).

Skårer:
### health = 73.0/100 (confidence 57 %, health-recipe@1.1.0)
  Rettens helseskår (health-recipe@1.1.0) fra næringsprofil per 100 g (55 av 55 vektpoeng dekket).
  Delskårer: Næringstetthet (bidrag 35.0, vekt 55 %); Uheldig belastning (bidrag 38.0, vekt 45 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene – blant annet pga. vanntap/fettopptak, proteinendringer og stoffer som kan dannes ved steking/grilling. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 4 av 6 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen.

### environment = 60.1/100 (confidence 68 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 16.9, vekt 28 %); Arealbeslag (bidrag 8.6, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 8.9, vekt 11 %); Vannbruk (bidrag 2.9, vekt 11 %); Biodiversitet og avskoging (bidrag 14.0, vekt 22 %); Eutrofiering og forsuring (bidrag 8.8, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 4 av 6 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 48.1/100 (confidence 16 %, welfare-recipe@1.0.0)
  Rettens dyrevelferd (welfare-recipe@1.0.0): massevektet over 2 animalske ingredienser.
  Delskårer: Melk (bidrag 48.0, vekt 82 %); Egg (bidrag 0.2, vekt 18 %)
  Forbehold: Massevektet welfare@1.0.0 over rettens animalske ingredienser (intensiv størrelse). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 4 av 6 linjer fikk masse; uløste linjer inngår ikke.

### ethics = 58.9/100 (confidence 39 %, ethics-recipe@1.0.0)
  Rettens etikkskår (ethics-recipe@1.0.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 73.0, vekt 30 %); Miljø (rett) (bidrag 60.1, vekt 35 %); Dyrevelferd (rett) (bidrag 48.1, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 4 av 6 linjer fikk masse; uløste linjer inngår ikke.

Forklaring (kort): Amerikanske pannekaker får en helseskår på 73/100, en miljøskår på 60/100, en dyrevelferdsskår på 48/100 og en samlet etikkskår på 59/100. Mel, melk, egg og sukker er kildebelagt på næring, så helse- og miljøtallene er rimelig sikre. Dyrevelferdstallet er usikkert (16 %) fordi melk og egg mangler norsk velferdsbevis og bør leses som foreløpig.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.1.0, environment-recipe@1.1.0, welfare-recipe@1.0.0 og ethics-recipe@1.0.0 over rettens masse-løste ingredienser (massedekning 67 %). Helse (73,0; konfidens 57 %): Næringstetthet (35,0) og Uheldig belastning (38,0). Miljø (60,1; konfidens 68 %) er massevektet intensitet med hvetemel (P&N Wheat & Rye), melk (P&N Milk), egg (P&N Eggs) og sukker mappet. Dyrevelferd (48,1; konfidens 16 %) er massevektet over melk (vekt 82 %) og egg (18 %) uten norsk velferdsbevis. Etikk (58,9; konfidens 39 %) = 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35.
Forbehold: Dyrevelferd (48/100, 16 %) bygger på melk og egg uten norsk velferdsbevis; bør vises som foreløpig. | Bakepulver er et nytt ingrediensutkast uten kildebelagt data, og salt er oppgitt som «en klype» (uspesifisert). | Massedekning 67 %: salt (klype) og delvis ss-mengder inngår ikke; mel/melk/egg bærer massen. | Skårene er beregnet fra rå råvarer; steking endrer profilen noe.
