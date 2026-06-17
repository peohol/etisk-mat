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
Tabbouleh (6 porsjoner, 11 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Tabbouleh I (src-wikibooks-cookbook).

Skårer:
### health = 51.5/100 (confidence 51 %, health-recipe@1.1.0)
  Rettens helseskår (health-recipe@1.1.0) fra næringsprofil per 100 g (55 av 55 vektpoeng dekket).
  Delskårer: Næringstetthet (bidrag 32.9, vekt 55 %); Uheldig belastning (bidrag 18.6, vekt 45 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene – blant annet pga. vanntap/fettopptak, proteinendringer og stoffer som kan dannes ved steking/grilling. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 8 av 11 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen.

### environment = 62.6/100 (confidence 45 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 18.7, vekt 28 %); Arealbeslag (bidrag 9.6, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 5.7, vekt 11 %); Vannbruk (bidrag 1.8, vekt 11 %); Biodiversitet og avskoging (bidrag 17.8, vekt 22 %); Eutrofiering og forsuring (bidrag 9.1, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 8 av 11 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### ethics = 56.8/100 (confidence 48 %, ethics-recipe@1.0.0)
  Rettens etikkskår (ethics-recipe@1.0.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 51.5, vekt 50 %); Miljø (rett) (bidrag 62.6, vekt 50 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,50 × (Miljø/100)^0,50. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 8 av 11 linjer fikk masse; uløste linjer inngår ikke. | Dyrevelferd ikke aktuelt: Retten har ingen animalske ingredienser (med løst masse); dyrevelferd er ikke aktuelt.

Forklaring (kort): Tabbouleh får en helseskår på 52/100, en miljøskår på 63/100 og en samlet etikkskår på 57/100. Det er en plantebasert urtesalat der bulgur, olivenolje, sitronsaft, persille og tomat er kildebelagt på næring, og de fleste også på miljø. Den rikelige olivenoljen trekker ned helsetallet noe, og samlet sikkerhet er moderat.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.1.0, environment-recipe@1.1.0 og ethics-recipe@1.0.0 over rettens masse-løste ingredienser (massedekning 73 %). Helse (51,5; konfidens 51 %): Næringstetthet (32,9) og Uheldig belastning (18,6) – mye olje gir fett-belastning. Miljø (62,6; konfidens 45 %) er massevektet intensitet med bulgur (P&N Wheat & Rye), olivenolje (Olive Oil), tomat (Tomatoes), persille (Other Vegetables, proxy) og sitronsaft (Citrus Fruit) mappet. Etikk (56,8; konfidens 48 %) = 100 × (Helse/100)^0,50 × (Miljø/100)^0,50; dyrevelferd er ikke aktuelt (ingen animalsk råvare).
Forbehold: Bulgurmengden (140 g for «1 kopp tørr») og persille (50 g for «1 bunt») er kuratert porsjonsomregning fra kopp/bunt; kildemålet er bevart i note. | Grønn/rød paprika og oliven er valgfrie og opprettet som nye ingrediensutkast uten kildedata. | Persille er miljømappet til P&N «Other Vegetables» som proxy (ingen egen urtekategori). | Skårene er beregnet fra rå råvarer; salaten serveres kald.
