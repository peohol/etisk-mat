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
Krydret tomatsuppe (4 porsjoner, 7 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Spicy Tomato Soup (src-wikibooks-cookbook).

Skårer:
### health = 52.1/100 (confidence 49 %, health-recipe@1.1.0)
  Rettens helseskår (health-recipe@1.1.0) fra næringsprofil per 100 g (55 av 55 vektpoeng dekket).
  Delskårer: Næringstetthet (bidrag 25.0, vekt 55 %); Uheldig belastning (bidrag 27.0, vekt 45 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene – blant annet pga. vanntap/fettopptak, proteinendringer og stoffer som kan dannes ved steking/grilling. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 4 av 7 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen.

### environment = 67.6/100 (confidence 61 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 17.4, vekt 28 %); Arealbeslag (bidrag 9.7, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 9.4, vekt 11 %); Vannbruk (bidrag 4.3, vekt 11 %); Biodiversitet og avskoging (bidrag 17.8, vekt 22 %); Eutrofiering og forsuring (bidrag 9.1, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 4 av 7 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 1.0/100 (confidence 0 %, welfare-recipe@1.0.0)
  Rettens dyrevelferd (welfare-recipe@1.0.0): massevektet over 1 animalske ingredienser.
  Delskårer: Kremfløte (bidrag 1.0, vekt 100 %)
  Forbehold: Massevektet welfare@1.0.0 over rettens animalske ingredienser (intensiv størrelse). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 4 av 7 linjer fikk masse; uløste linjer inngår ikke.

### ethics = 14.3/100 (confidence 0 %, ethics-recipe@1.0.0)
  Rettens etikkskår (ethics-recipe@1.0.0): geometrisk middel av rettens delskårer, med cap.
  Delskårer: Helse (rett) (bidrag 52.1, vekt 30 %); Miljø (rett) (bidrag 67.6, vekt 35 %); Dyrevelferd (rett) (bidrag 1.0, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 4 av 7 linjer fikk masse; uløste linjer inngår ikke. | Cap utløst: Dyrevelferd 1.0 < 20 → tak 25.

Forklaring (kort): Krydret tomatsuppe får en helseskår på 52/100 og en miljøskår på 68/100. Suppen er omtrent halvt hermetisk tomat og halvt kremfløte. Dyrevelferd kan vi i praksis ikke vurdere: kremfløte mangler norsk velferdsbevis, så velferdstallet og dermed den samlede etikkskåren står på null grunnlag (0 % sikkerhet) og skal leses som «ikke vurdert», ikke som en reell dom. På nettsiden vises velferd bare for animalske retter med velferdsbevis, så der utelates den.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.1.0, environment-recipe@1.1.0, welfare-recipe@1.0.0 og ethics-recipe@1.0.0 over rettens masse-løste ingredienser (massedekning 57 %: hermetisk tomat 800 g og kremfløte 930 g bærer massen). Helse (52,1; konfidens 49 %): Næringstetthet (25,0) og Uheldig belastning (27,0) – fløtens fett trekker ned. Miljø (67,6; konfidens 61 %) er massevektet intensitet med tomat (P&N Tomatoes) mappet og kremfløte mappet til P&N «Milk» som meieri-PROXY – dette undervurderer trolig fløtens konsentrerte fotavtrykk. Dyrevelferd (1,0; konfidens 0 %): kremfløte er eneste animalske råvare og mangler velferdsbevis helt, så delskåren er en bunn-placeholder. Etikk (14,3; konfidens 0 %) = 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35 og er derfor ikke meningsfull før velferd er vurdert; nettlaget reberegner etikk live uten welfare når velferdsbevis mangler.
Forbehold: Dyrevelferd er IKKE vurdert (0 % sikkerhet): kremfløte mangler norsk velferdsbevis. Pipeline-snapshotet viser en placeholder (welfare 1, etikk 14); nettlaget utelater welfare og reberegner etikk fra helse + miljø. | Kremfløte er miljømappet til P&N «Milk» som proxy og undervurderer trolig fløtens fotavtrykk – bør reviewes (krever repo-eier-/kuratering for en egen fløte-kategori). | hvitløkspulver og kajennepepper er nye ingrediensutkast uten kildebelagt data. | Skårene er beregnet fra rå råvarer; suppen kokes/reduseres, noe som konsentrerer den.
