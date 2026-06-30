# ADR 0135: Uvurdert dyrevelferd skal ikke gi kunstig lav etikk

- Status: Akseptert (repo-eier-rapport 2026-06-30, PR #388)
- Dato: 2026-06-30
- Relatert: ADR 0034 (welfare@1.0.0), ADR 0035 (ethics@1.0.0), ADR 0037 (oppskriftsskårer),
  ADR 0093 (levedyktighetsgaten), ADR 0111 (`missing_welfare`-deteksjon),
  `docs/scoring/recipe-aggregation-1.0.0.md`

## Kontekst

Den andre reelle agent-kjøringen (PR #388) importerte «Gulrotsuppe», som inneholder matfløte (meieri).
`acquire-gaps` henter ikke dyrevelferd automatisk for meieri – norsk meieri-velferd krever en manuell
rubrikk-vurdering – så matfløtens velferdsdata manglet. Resultatet ble feil:

| Dimensjon | Skår | Konfidens |
|-----------|------|-----------|
| Dyrevelferd | **1/100** | 0 % |
| Etikk | **16/100** | 0 % (cap «dyrevelferd < 20») |

Årsaken: en animalsk ingrediens uten skårbar velferdsdata fikk en GULV-verdi (1/100) i stedet for å
være «Ikke vurdert». `recipeWelfare` snittet inn denne 1-eren, og `composeEthics` slo så til
velferds-cap-en (dyrevelferd < 20 → tak 25) på plassholderen – så etikken ble kunstig lav. Manglende
data ble behandlet som KATASTROFAL velferd. Det bryter med prinsippet «manglende data signaliseres med
lav/ingen confidence, ikke med en dårlig skår» (ADR 0037 valg 4, og «Ikke vurdert» vs. «dårlig»).

## Beslutning

**Skill «dyrevelferd ikke vurdert (mangler data)» fra «dyrevelferd er dårlig», og la den uvurderte
tilstanden aldri trekke etikken ned.**

1. **Velferd per rett (`welfare-recipe@1.1.0`):** en animalsk ingrediens teller bare i rettens
   velferdsskår hvis den har SKÅRBAR velferdsdata (`isScorableWelfareEvidence`). Uvurderte animalske
   linjer holdes UTENFOR snittet (i stedet for å bidra med 1/100) og senker confidence via masseandelen.
   - **Fisk er unntaket:** den strenge føre-var-modellen i `welfare@1.0.0` (lav verdi uten data) er en
     bevisst vurdering, ikke et datahull – fisk skåres alltid.
   - Har INGEN animalsk ingrediens velferdsdata, returnerer rettens velferd en egen tilstand
     `{ applicable: true, assessed: false }` = «Ikke vurdert» (med `unassessedIngredientIds`), aldri en
     `Score` på 1/100.
2. **Etikk per rett (`ethics-recipe@1.1.0`):** dyrevelferd inngår KUN når den faktisk er vurdert. Er den
   relevant men uvurdert, regnes etikk fra helse+miljø (planteformelen 0,50/0,50), med en tydelig
   caveat og senket confidence (× 0,5) for å signalisere at en relevant dimensjon mangler. Den gamle
   gulv-verdien som utløste velferds-cap brukes aldri – så etikken blir ikke kunstig lav. Når dyrevelferd
   ER vurdert (inkl. fisk), er caps/veto uendret.

Oppskriften publiseres fortsatt (manglende data holder aldri tilbake, ADR 0037/0093), og
`missing_welfare`-detektoren (ADR 0111) flagger hullet for review. Når admin senere legger inn en
norsk meieri-velferdsvurdering, skåres dyrevelferd som normalt og inngår i etikken.

## Alternativer vurdert

- **Holde oppskriften på `needs_review` til velferd er fylt:** forkastet – bryter «manglende data holder
  aldri tilbake», og hullet er allerede fanget av `missing_welfare`-review.
- **Også markere ETIKK som «Ikke vurdert»:** forkastet for nå – helse+miljø er reelt kjent, og en
  etikkskår fra dem (med caveat + senket confidence) er mer informativ enn ingenting.

## Konsekvenser

- En oppskrift med en velferdsrelevant ingrediens uten data får ikke lenger kunstig lav etikk; etikken
  reflekterer det som faktisk er kjent (helse+miljø), med tydelig forbehold.
- Uendret for rene planteretter (`not_applicable`) og for retter der alle animalske ingredienser har
  velferdsdata (inkl. fiskens strenge modell, og cap-/veto-reglene).
- Versjonsbump: `welfare-recipe@1.1.0`, `ethics-recipe@1.1.0` (+ dataVersioner). Web regner skår live, så
  effekten slår inn ved neste visning; det innbakte bundlet refreshes ved neste `sync:recipes`.
- IKKE i scope (egen sak): `acquire-gaps` ga `ing-mvt-vann` en Kassalapp-flaskevannspris – feil for
  springvann (Codex P2 på #388).
