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
Lasagne (4 porsjoner, 19 ulike ingredienser).

## Evidenspakke
Kilde: Lasagne (src-etisk-mat-egne-oppskrifter).

Skårer:
### health = 63.4/100 (confidence 40 %, health-recipe@1.1.0)
  Rettens helseskår (health-recipe@1.1.0) fra næringsprofil per 100 g (55 av 55 vektpoeng dekket).
  Delskårer: Næringstetthet (bidrag 29.2, vekt 55 %); Uheldig belastning (bidrag 34.2, vekt 45 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene – blant annet pga. vanntap/fettopptak, proteinendringer og stoffer som kan dannes ved steking/grilling. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 10 av 21 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen.

### environment = 64.0/100 (confidence 70 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 17.5, vekt 28 %); Arealbeslag (bidrag 9.2, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 9.0, vekt 11 %); Vannbruk (bidrag 4.1, vekt 11 %); Biodiversitet og avskoging (bidrag 15.3, vekt 22 %); Eutrofiering og forsuring (bidrag 9.0, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 10 av 21 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 55.9/100 (confidence 14 %, welfare-recipe@1.0.0)
  Rettens dyrevelferd (welfare-recipe@1.0.0): massevektet over 3 animalske ingredienser.
  Delskårer: Smør (bidrag 2.4, vekt 4 %); Melk (bidrag 53.4, vekt 91 %); Parmesan (bidrag 0.0, vekt 5 %)
  Forbehold: Massevektet welfare@1.0.0 over rettens animalske ingredienser (intensiv størrelse). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 10 av 21 linjer fikk masse; uløste linjer inngår ikke.

### ethics = 60.9/100 (confidence 33 %, ethics-recipe@1.0.0)
  Rettens etikkskår (ethics-recipe@1.0.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 63.4, vekt 30 %); Miljø (rett) (bidrag 64.0, vekt 35 %); Dyrevelferd (rett) (bidrag 55.9, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 10 av 21 linjer fikk masse; uløste linjer inngår ikke.

Forklaring (kort): Lasagne får en helseskår på 63/100, miljøskår 64/100, dyrevelferd 56/100 og en samlet etikkskår på 61/100. Dette er et grovt anslag: bare omtrent halvparten av rettens masse er sikkert beregnet, og datagrunnlaget for kjøtt/meieri er tynt. Tallene må derfor leses som foreløpige.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.1.0, environment-recipe@1.1.0, welfare-recipe@1.0.0 og ethics-recipe@1.0.0 over rettens masse-løste ingredienser. Massedekning er 48 %, så uløste mengder gir et grovt estimat (reflektert i confidence). Helse 63,4 (konfidens 40 %) fra Matvaretabellen; miljø 64,0 (konfidens 70 %) fra Poore & Nemecek/AGRIBALYSE/DeDuCE; dyrevelferd 55,9 (konfidens 14 %) fra Animalia-baserte rubrikker for storfe/meieri – lav konfidens fordi datagrunnlaget er tynt og delvis sjablong; etikk 60,9 (konfidens 33 %) som geometrisk middel av delskårene. Confidence er nå mer representativ etter ADR 0096 (kildeløse delskårer trekker ikke ned), men holdes nede av lav massedekning og tynt velferdsgrunnlag.
Forbehold: Grovt estimat: kun ~48 % av rettens masse er sikkert beregnet (uspesifiserte/uløste mengder). | Dyrevelferdsgrunnlaget for kjøtt/meieri er tynt (lav konfidens, delvis sjablong). | Skårene er beregnet fra rå råvarer; tilberedning kan endre profilen. | Miljøtallene bygger på internasjonale LCA-snitt; norsk produksjon kan avvike.
