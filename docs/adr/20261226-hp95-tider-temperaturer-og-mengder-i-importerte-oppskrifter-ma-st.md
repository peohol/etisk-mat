# ADR 20261226-hp95: Tider, temperaturer og mengder i importerte oppskrifter må stå i kilden

- Status: Akseptert
- Dato: 2026-12-26
- Bygger på: ADR 20261226-a2bw, ADR 0054, ADR 0101, ADR 0184

> **Utvidet av [ADR 20270101-jzmf](20270101-jzmf-anslatt-tid-og-vanskelighet-pa-rettene-kontrollert-i-agentko.md):** appen kan vise et kontrollert anslag på tid, merket og atskilt fra kildens tid.

## Kontekst

[#689](https://github.com/peohol/etisk-mat/issues/689) viste at elleve av 31 oppskrifter hadde en samlet
tid modellen selv hadde funnet på. Det er samme feiltype som porsjonene og skivevektene i #674. I stedet for
å finne slike felt ett og ett, gikk vi gjennom alt modellen fyller ut under importen:

| Felt | Kontroll før | Funn i oppskriftene |
|---|---|---|
| Samlet tid | ingen | 11 oppskrifter |
| Mengder kilden ikke oppgir | bare tapte og feilleste mengder | 25 linjer i 11 oppskrifter («Potatoes» → 800 g) |
| Tider og grader i trinnene | ingen | ingen |
| Nedtelling i veiledede steg | ingen | 1 («til de er møre» → 15 minutter) |
| Tall i uthentingen | bare porsjoner | ingen |
| Skår, pris per porsjon, publiseringsstatus | ble overskrevet senere | ingen |
| Porsjoner, vekt per stykk, intervaller | ADR 20261226-a2bw og ADR 0101 | – |

## Beslutning

1. **Uthentingen har bare kildens tall.** Koden avviser ingredienslinjer og trinn med et tall råkilden ikke
   har, som siffer eller tallord.
2. **Samlet tid er belagt eller tom.** Uthentingen oppgir `totalTimeMinutes` sammen med `totalTimeText`,
   kildens egne ord. Oppgir kilden deltider for hele retten («Prep: 10 min, cook: 20 min»), legges de
   sammen. Av et intervall gjelder høyeste verdi, som for mengder. Tiden for ett trinn er ikke samlet tid.
   Koden setter feltet fra uthentingen, uansett hva standardiseringen skriver. En oppskrift uten samlet tid
   holdes ikke tilbake.
3. **En mengde må kunne leses ut av kildelinjen**, eller av trinnene når ingrediensen bare står der. Et
   antall eller volum gjort om til en gjettet vekt avvises også. Vekten regnes ut fra kildebelagte fakta.
4. **Tider og grader i trinnene må stå i kildens trinn.** Fahrenheit og britisk
   gassmerke (gas mark 4 = 350 °F, 25 °F per merke) regnes om (innenfor 5 °C). Trinnene oppgir alltid
   celsius (gassmerke fra 28.12.2026, PR 909). Nedtellinger må stå i fremgangsmåten eller ligge i et
   intervall den oppgir.
5. **Skår, pris, strukturerte steg og status fra modellen forkastes** i standardiseringen.

Et avvik stopper steget med en melding om hvilket tall som er feil, så agenten kan svare på nytt.

## Vurdert og ikke gjort

- **Summere tider fra trinnene.** Summen mangler tiden for å skrelle og kutte og teller parallelle steg
  dobbelt. Den ville sett mer nøyaktig ut enn den er.
- **Vise lang hviletid for seg** («minst 4 timer kaldt»). Hviletiden står i stegene. En egen visning krever
  at koden trygt skiller hvile fra koking, og det gjør den ikke i dag.
- **Kontrollere stegrettinger (`edit_steps`) på samme måte.** De bygger på kilden, ikke på oppskriften, og går
  gjennom uavhengig kontroll.

## Konsekvenser

- En test holder alle importerte oppskrifter til reglene. De 25 eldre linjene står på en liste i testen til
  Kunnskap har rettet dem ([#695](https://github.com/peohol/etisk-mat/issues/695)).
- Tzatziki viser ikke lenger 250 minutter. En migrasjon fjerner tallet fra databasen.
- Fritekst (beskrivelse, merkelapper) og valg som tilstand og utstyr er fortsatt modellens tolkning.
