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
Eggerøre (1 porsjoner, 5 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Basic Scrambled Eggs (src-wikibooks-cookbook).

Skårer:
### health = 57.9/100 (confidence 68 %, health-recipe@1.1.0)
  Rettens helseskår (health-recipe@1.1.0) fra næringsprofil per 100 g (55 av 55 vektpoeng dekket).
  Delskårer: Næringstetthet (bidrag 35.5, vekt 55 %); Uheldig belastning (bidrag 22.4, vekt 45 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene – blant annet pga. vanntap/fettopptak, proteinendringer og stoffer som kan dannes ved steking/grilling. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 4 av 5 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen.

### environment = 57.5/100 (confidence 10 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 16.4, vekt 28 %); Arealbeslag (bidrag 7.8, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 8.8, vekt 11 %); Vannbruk (bidrag 3.3, vekt 11 %); Biodiversitet og avskoging (bidrag 12.2, vekt 22 %); Eutrofiering og forsuring (bidrag 8.9, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 4 av 5 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 15.8/100 (confidence 6 %, welfare-recipe@1.0.0)
  Rettens dyrevelferd (welfare-recipe@1.0.0): massevektet over 3 animalske ingredienser.
  Delskårer: Egg (bidrag 0.7, vekt 74 %); Melk (bidrag 7.9, vekt 14 %); Smør (bidrag 7.1, vekt 12 %)
  Forbehold: Massevektet welfare@1.0.0 over rettens animalske ingredienser (intensiv størrelse). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 4 av 5 linjer fikk masse; uløste linjer inngår ikke.

### ethics = 25.0/100 (confidence 15 %, ethics-recipe@1.0.0)
  Rettens etikkskår (ethics-recipe@1.0.0): geometrisk middel av rettens delskårer, med cap.
  Delskårer: Helse (rett) (bidrag 57.9, vekt 30 %); Miljø (rett) (bidrag 57.5, vekt 35 %); Dyrevelferd (rett) (bidrag 15.8, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 4 av 5 linjer fikk masse; uløste linjer inngår ikke. | Cap utløst: Dyrevelferd 15.8 < 20 → tak 25.

Forklaring (kort): Eggerøre får en helseskår på 58/100, en miljøskår på rundt 57/100 og en samlet etikkskår på 25/100. Helsetallet er rimelig sikkert – alle ingrediensene er kildebelagt på næring. Den lave etikkskåren skyldes dyrevelferd: egg, melk og smør gir en velferdsdimensjon, men vi mangler norsk velferdsbevis, så den faller til en intensiv-antakelse og bør leses som «foreløpig»/«ikke vurdert», ikke som en reell dårlig-velferd-dom.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.1.0, environment-recipe@1.1.0, welfare-recipe@1.0.0 og ethics-recipe@1.0.0 over rettens masse-løste ingredienser (massedekning 80 %; egg løst via standardvekt). Helse (57,9; konfidens 68 %): Næringstetthet (bidrag 35,5) og Uheldig belastning (bidrag 22,4), full næringsdekning (5/5). Miljø: massevektet intensitet; egg er nå mappet til P&N «Eggs» og melk til «Milk», mens smør mangler P&N – nettlaget reberegner miljøskåren live fra gjeldende mapping. Dyrevelferd (15,8; konfidens 6 %) er massevektet over egg, melk og smør uten norsk velferdsbevis (intensiv-antakelse) – derav svært lav konfidens. Etikk (25,0; konfidens 15 %) er 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35; den lave velferdsdelen drar etikken ned.
Forbehold: Dyrevelferd (16/100, 6 %) hviler på en intensiv-antakelse uten norsk velferdsbevis; nettlaget viser velferd bare for animalske retter med velferdsbevis, ellers «Ikke vurdert». | Smør mangler P&N-miljømapping; egg og melk er mappet. Nettlaget reberegner miljøskåren live. | Melk og smør er oppgitt i ss og bidrar bare delvis til massen; egg bærer mesteparten. | Skårene er beregnet fra rå råvarer; steking i smør endrer profilen noe.
