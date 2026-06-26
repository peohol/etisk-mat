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
Osteomelett (1 porsjoner, 4 ulike ingredienser).

## Vurderingsgrunnlag
### health = 46.3/100 (confidence 81 %, health-recipe@1.2.1)
  Rettens helseskår (health-recipe@1.2.1, nutrient profiling) fra massevektet næringsprofil per 100 g (90 av 90 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 17.4, vekt 39 %); Uheldig næringsbelastning (bidrag 24.3, vekt 39 %); Makroprofil/forholdstall (bidrag 4.6, vekt 22 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 28.5/100 (confidence 61 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 4.4, vekt 28 %); Arealbeslag (bidrag 0.8, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 5.7, vekt 11 %); Vannbruk (bidrag 0.0, vekt 11 %); Biodiversitet og avskoging (bidrag 12.2, vekt 22 %); Eutrofiering og forsuring (bidrag 5.4, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 59.6/100 (confidence 32 %, welfare-recipe@1.0.0)
  Rettens dyrevelferd (welfare-recipe@1.0.0): massevektet over 3 animalske ingredienser.
  Delskårer: Egg (bidrag 19.5, vekt 31 %); Gulost (bidrag 37.6, vekt 64 %); Smør (bidrag 2.5, vekt 4 %)
  Forbehold: Massevektet welfare@1.0.0 over rettens animalske ingredienser (intensiv størrelse). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt.

### ethics = 42.7/100 (confidence 53 %, ethics-recipe@1.0.1)
  Rettens etikkskår (ethics-recipe@1.0.1): geometrisk middel av rettens delskårer.
  Delskårer: Helse (rett) (bidrag 46.3, vekt 30 %); Miljø (rett) (bidrag 28.5, vekt 35 %); Dyrevelferd (rett) (bidrag 59.6, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt.
