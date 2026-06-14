# Oppgave (versjon explanation-generation@0.1.0)
Skriv to forklaringer av vurderingsgrunnlaget for denne oppskriften.
Produser JSON som validerer mot Explanation-skjemaet i @etisk-mat/domain.

## Regler
- All brukerrettet tekst skal være på norsk bokmål.
- Tillatte visningsenheter er: g, ml, ts, ss, stk. Intern beregning skjer i gram/ml. For stk må kanonisk mengde (g/ml) være sporbar (standardvekt per stykk eller eksplisitt oppgitt).
- Oppgi alltid kilde/provenance. Ikke finn på fakta eller kilder.
- Marker usikkerhet eksplisitt med et confidence-tall mellom 0 og 1.
- Utdata SKAL være gyldig JSON som validerer mot det oppgitte skjemaet.
- Ikke hent data ved fri crawling av tilfeldige nettsider.
- Gjør INGEN nye vurderinger: ikke hent nye kilder, ikke endre tall, ikke legg til påstander.
- `shortText`: kort, klart språk for vanlige brukere. Ingen fagsjargong.
- `technicalText`: kildebruk, delskårer/vekter og usikkerhet, presist og etterprøvbart.
- Vær ærlig om usikkerhet og datahull; legg forbehold i `caveats`.
- Ikke få tall til å se mer presise ut enn grunnlaget tillater.

## Subjekt (oppskrift)
Ovnsbakte poteter med hvitløk (4 porsjoner, 5 ulike ingredienser).

## Vurderingsgrunnlag
### health = 67.9/100 (confidence 47 %, health-recipe@1.0.0)
  Rettens helseskår (health-recipe@1.0.0) fra næringsprofil per 100 g (55 av 100 vektpoeng dekket).
  Delskårer: Næringstetthet (bidrag 29.8, vekt 30 %); Uheldig belastning (bidrag 38.1, vekt 25 %); Matrise og prosessering (bidrag 0.0, vekt 15 %); Biotilgjengelighet og interaksjoner (bidrag 0.0, vekt 10 %); Utfallsdata for matgruppen (bidrag 0.0, vekt 20 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene – blant annet pga. vanntap/fettopptak, proteinendringer og stoffer som kan dannes ved steking/grilling. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Matrise og prosessering: Krever prosesseringsbevis – ikke tilgjengelig ennå. | Biotilgjengelighet og interaksjoner: Krever biotilgjengelighetsbevis – ikke tilgjengelig ennå. | Utfallsdata for matgruppen: Krever matgruppe-utfallsbevis – ikke tilgjengelig ennå. | Vi har data for bare deler av dette, så vurderingen er ufullstendig.

### environment = 79.4/100 (confidence 64 %, environment-recipe@1.0.0)
  Rettens miljøskår (environment-recipe@1.0.0) fra massevektet intensitet (90 av 100 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 23.8, vekt 25 %); Arealbeslag (bidrag 12.8, vekt 15 %); Pesticid- og økotoksisk belastning (bidrag 9.6, vekt 10 %); Vannbruk (bidrag 5.2, vekt 10 %); Biodiversitet og avskoging (bidrag 17.8, vekt 20 %); Eutrofiering og forsuring (bidrag 10.2, vekt 10 %); Norsk logistikk, sesong og kjølekjede (bidrag 0.0, vekt 10 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Norsk logistikk, sesong og kjølekjede: Krever logistikkbevis – ikke tilgjengelig ennå. | Vi har data for bare deler av dette, så vurderingen er ufullstendig.

### ethics = 73.4/100 (confidence 55 %, ethics-recipe@1.0.0)
  Rettens etikkskår (ethics-recipe@1.0.0): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 67.9, vekt 50 %); Miljø (rett) (bidrag 79.4, vekt 50 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,50 × (Miljø/100)^0,50. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Dyrevelferd ikke aktuelt: Retten har ingen animalske ingredienser (med løst masse); dyrevelferd er ikke aktuelt.
