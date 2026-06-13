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
### health = 63.4/100 (confidence 22 %, health-recipe@1.0.0)
  Rettens helseskår (health-recipe@1.0.0) fra næringsprofil per 100 g (55 av 100 vektpoeng dekket).
  Delskårer: Næringstetthet (bidrag 29.2, vekt 30 %); Uheldig belastning (bidrag 34.2, vekt 25 %); Matrise og prosessering (bidrag 0.0, vekt 15 %); Biotilgjengelighet og interaksjoner (bidrag 0.0, vekt 10 %); Utfallsdata for matgruppen (bidrag 0.0, vekt 20 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene – blant annet pga. vanntap/fettopptak, proteinendringer og stoffer som kan dannes ved steking/grilling. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 10 av 21 linjer fikk masse; uløste linjer inngår ikke. | Matrise og prosessering: Krever prosesseringsbevis – ikke tilgjengelig ennå. | Biotilgjengelighet og interaksjoner: Krever biotilgjengelighetsbevis – ikke tilgjengelig ennå. | Utfallsdata for matgruppen: Krever matgruppe-utfallsbevis – ikke tilgjengelig ennå. | Vi har data for bare deler av dette, så vurderingen er ufullstendig.

### welfare = 1.0/100 (confidence 0 %, welfare-recipe@1.0.0)
  Rettens dyrevelferd (welfare-recipe@1.0.0): massevektet over 3 animalske ingredienser.
  Delskårer: Smør (bidrag 0.0, vekt 4 %); Melk (bidrag 0.9, vekt 91 %); Parmesan (bidrag 0.0, vekt 5 %)
  Forbehold: Massevektet welfare@1.0.0 over rettens animalske ingredienser (intensiv størrelse). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 10 av 21 linjer fikk masse; uløste linjer inngår ikke.

Forklaring (kort): Helsevurderingen av denne lasagnen er foreløpig et grovt anslag: omtrent 63 av 100, men med lav sikkerhet. Grunnen er at vi bare har næringstall for noen av ingrediensene, og at flere mengder i oppskriften er upresise («masse basilikum», «salt etter behov», antall lasagneplater). Tallet kan derfor endre seg når datagrunnlaget blir mer komplett. Dyrevelferd kan vi ikke vurdere ennå – vi mangler kilder for det.
Forklaring (teknisk): Helseskår health-recipe@1.0.0 = 63,4/100, men confidence er bare 22 %. To av fem delskårer er dekket: næringstetthet (fiber/protein) og uheldig belastning (salt/sukker/mettet fett), til sammen 55 av 100 vektpoeng; matrise/prosessering, biotilgjengelighet og matgruppe-utfall mangler bevisgrunnlag og teller ikke. Skåren er massevektet, men bare 10 av 21 ingredienslinjer fikk masse – uspesifiserte mengder og ingredienser uten tetthet (vann, miso, pepper, muskatnøtt) er utelatt, noe som trekker confidence ned. Næringstallene er hentet fra Matvaretabellen (per 100 g rå råvare). Dyrevelferd (welfare-recipe@1.0.0) har confidence 0 %: vi har ingen velferdsbevis for melk/smør/parmesan, så verdien (1/100) er ikke en reell vurdering. Miljø og etikk er ikke beregnet (mangler miljødata).
Forbehold: Grovt estimat: bare 10 av 21 ingredienslinjer har masse, og 2 av 5 helse-delskårer er dekket. | Beregnet fra rå råvarer; ferdig tilberedt rett kan avvike. | Dyrevelferd, miljø og etikk er ikke vurdert (mangler kildedata). | Tallene er ikke publisert – oppskriften er et utkast til vurdering.
