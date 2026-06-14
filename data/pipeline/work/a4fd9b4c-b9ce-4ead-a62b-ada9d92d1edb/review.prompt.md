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
### health = 66.4/100 (confidence 47 %, health-recipe@1.0.0)
  Rettens helseskår (health-recipe@1.0.0) fra næringsprofil per 100 g (55 av 100 vektpoeng dekket).
  Delskårer: Næringstetthet (bidrag 29.6, vekt 30 %); Uheldig belastning (bidrag 36.9, vekt 25 %); Matrise og prosessering (bidrag 0.0, vekt 15 %); Biotilgjengelighet og interaksjoner (bidrag 0.0, vekt 10 %); Utfallsdata for matgruppen (bidrag 0.0, vekt 20 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene – blant annet pga. vanntap/fettopptak, proteinendringer og stoffer som kan dannes ved steking/grilling. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Matrise og prosessering: Krever prosesseringsbevis – ikke tilgjengelig ennå. | Biotilgjengelighet og interaksjoner: Krever biotilgjengelighetsbevis – ikke tilgjengelig ennå. | Utfallsdata for matgruppen: Krever matgruppe-utfallsbevis – ikke tilgjengelig ennå. | Vi har data for bare deler av dette, så vurderingen er ufullstendig.

### environment = 81.2/100 (confidence 59 %, environment-recipe@1.0.0)
  Rettens miljøskår (environment-recipe@1.0.0) fra massevektet intensitet (90 av 100 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 24.2, vekt 25 %); Arealbeslag (bidrag 14.0, vekt 15 %); Pesticid- og økotoksisk belastning (bidrag 8.5, vekt 10 %); Vannbruk (bidrag 6.3, vekt 10 %); Biodiversitet og avskoging (bidrag 17.8, vekt 20 %); Eutrofiering og forsuring (bidrag 10.4, vekt 10 %); Norsk logistikk, sesong og kjølekjede (bidrag 0.0, vekt 10 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Norsk logistikk, sesong og kjølekjede: Krever logistikkbevis – ikke tilgjengelig ennå. | Vi har data for bare deler av dette, så vurderingen er ufullstendig.

### ethics = 73.4/100 (confidence 52 %, ethics-recipe@1.0.0)
  Rettens etikkskår (ethics-recipe@1.0.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 66.4, vekt 50 %); Miljø (rett) (bidrag 81.2, vekt 50 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,50 × (Miljø/100)^0,50. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Dyrevelferd ikke aktuelt: Retten har ingen animalske ingredienser (med løst masse); dyrevelferd er ikke aktuelt.

Forklaring (kort): Et rimelig, plantebasert tilbehør av norske rotgrønnsaker som kommer godt ut på både helse (ca. 66 av 100) og miljø (ca. 81 av 100). Tallene er grove anslag: for helse har vi foreløpig bare data for noen av delvurderingene, så sikkerheten er lav (47 %). Miljøtallene bygger i hovedsak på globale gjennomsnitt for råvarene. Fordi retten er helt plantebasert, vurderes ikke dyrevelferd.
Forklaring (teknisk): Helse 66,4/100 (health-recipe@1.0.0), confidence 47 %: kun næringstetthet og uheldig belastning er dekket (2 av 5 delvurderinger); matrise/prosessering, biotilgjengelighet og matgruppe-utfall mangler bevistyper. Næringstall fra Matvaretabellen (per 100 g rå råvare), full massedekning. Miljø 81,2/100 (environment-recipe@1.0.0), confidence 59 %: klima, areal, vann, forsuring/eutrofiering (Poore & Nemecek 2018), økotoksisitet (AGRIBALYSE) og biodiversitet (DeDuCE) for alle råvarene i retten – inkludert pastinakk og kålrot, som ble auto-hentet inn i korpuset før kanonisering; norsk logistikk/sesong mangler (90 av 100 vektpoeng dekket). Etikk 73,4/100 (ethics-recipe@1.0.0) som geometrisk middel av helse og miljø (0,50/0,50). Dyrevelferd er ikke aktuelt (ingen animalske ingredienser).
Forbehold: Grovt estimat: helseskåren bygger på 2 av 5 delvurderinger (confidence 47 %). | Beregnet fra rå råvarer; den ferdige retten kan avvike (vanntap ved steking). | Miljøtall er i hovedsak globale gjennomsnitt for råvarene; norsk logistikk/sesong er ikke inkludert. | Dyrevelferd er ikke vurdert fordi retten er plantebasert.
