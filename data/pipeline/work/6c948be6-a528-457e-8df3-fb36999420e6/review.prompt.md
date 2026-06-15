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
Enkel vinaigrette (8 porsjoner, 5 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Basic Vinaigrette (src-wikibooks-cookbook).

Skårer:
### health = 53.9/100 (confidence 9 %, health-recipe@1.0.0)
  Rettens helseskår (health-recipe@1.0.0) fra næringsprofil per 100 g (55 av 100 vektpoeng dekket).
  Delskårer: Næringstetthet (bidrag 22.1, vekt 30 %); Uheldig belastning (bidrag 31.8, vekt 25 %); Matrise og prosessering (bidrag 0.0, vekt 15 %); Biotilgjengelighet og interaksjoner (bidrag 0.0, vekt 10 %); Utfallsdata for matgruppen (bidrag 0.0, vekt 20 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene – blant annet pga. vanntap/fettopptak, proteinendringer og stoffer som kan dannes ved steking/grilling. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 1 av 5 linjer fikk masse; uløste linjer inngår ikke. | Matrise og prosessering: Krever prosesseringsbevis – ikke tilgjengelig ennå. | Biotilgjengelighet og interaksjoner: Krever biotilgjengelighetsbevis – ikke tilgjengelig ennå. | Utfallsdata for matgruppen: Krever matgruppe-utfallsbevis – ikke tilgjengelig ennå. | Vi har data for bare deler av dette, så vurderingen er ufullstendig.

### environment = 47.7/100 (confidence 64 %, environment-recipe@1.0.0)
  Rettens miljøskår (environment-recipe@1.0.0) fra massevektet intensitet (90 av 100 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 12.9, vekt 25 %); Arealbeslag (bidrag 3.9, vekt 15 %); Pesticid- og økotoksisk belastning (bidrag 5.7, vekt 10 %); Vannbruk (bidrag 0.0, vekt 10 %); Biodiversitet og avskoging (bidrag 17.8, vekt 20 %); Eutrofiering og forsuring (bidrag 7.4, vekt 10 %); Norsk logistikk, sesong og kjølekjede (bidrag 0.0, vekt 10 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 1 av 5 linjer fikk masse; uløste linjer inngår ikke. | Norsk logistikk, sesong og kjølekjede: Krever logistikkbevis – ikke tilgjengelig ennå. | Vi har data for bare deler av dette, så vurderingen er ufullstendig.

### ethics = 50.7/100 (confidence 25 %, ethics-recipe@1.0.0)
  Rettens etikkskår (ethics-recipe@1.0.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 53.9, vekt 50 %); Miljø (rett) (bidrag 47.7, vekt 50 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,50 × (Miljø/100)^0,50. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 1 av 5 linjer fikk masse; uløste linjer inngår ikke. | Dyrevelferd ikke aktuelt: Retten har ingen animalske ingredienser (med løst masse); dyrevelferd er ikke aktuelt.

Forklaring (kort): Også her er tallene grove anslag. Bare olivenoljen – som utgjør mesteparten av dressingen – har kildebelagte data og fikk beregnet mengde; eddik og dijonsennep mangler foreløpig nærings- og miljødata, og salt og pepper er oppgitt «etter behov» (uten mengde). Helse- og miljøtallene gjenspeiler derfor i praksis olivenoljen alene. Fordi retten er helt plantebasert, vurderes ikke dyrevelferd.
Forklaring (teknisk): Helse 53,9/100 (health-recipe@1.0.0), confidence 9 %: bare næringstetthet og uheldig belastning er dekket (av 5 delvurderinger); massedekning ~20 % (1 av 5 linjer – olivenoljen). Miljø 47,7/100 (environment-recipe@1.0.0), confidence 64 %: alle delskårer bygger på olivenolje (ing-mvt-olivenolje), den eneste ingrediensen med løst masse og miljødata (Poore & Nemecek, AGRIBALYSE-økotoksisitet, DeDuCE-biodiversitet); vannbruk trekker ned pga. olivenoljens knapphetsvektede vannfotavtrykk; norsk logistikk mangler. Etikk 50,7/100 (ethics-recipe@1.0.0) = geometrisk middel av helse og miljø (0,50/0,50). Dyrevelferd er ikke aktuelt (ingen animalske ingredienser).
Forbehold: Eddik og dijonsennep er nye ingrediens-utkast uten nærings- eller miljødata og inngår ikke i skårene. | Salt og pepper er oppgitt «etter behov» (uspesifisert mengde) og inngår ikke i massen. | Bare ~20 % av massen er løst (1 av 5 linjer – olivenoljen); skårene gjenspeiler i praksis olivenoljen alene. | Helseskåren bygger på 2 av 5 delvurderinger (confidence 9 %). | Beregnet fra rå råvarer; ferdig rett kan avvike. | Dyrevelferd er ikke vurdert fordi retten er plantebasert.
