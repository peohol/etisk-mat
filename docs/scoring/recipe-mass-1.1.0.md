# Massen til en oppskriftslinje (recipe-mass@1.1.0)

Massen er et faktatall i gram, ikke en skår. Næring, klima, dyrevelferd, etikk og helse regnes av den, og alle
gjelder det som spises. Koden er `resolveIngredientMassGrams` i
[`packages/scoring/src/mass.ts`](../../packages/scoring/src/mass.ts), og regelen for bein og skall er
`lineEdibleWeight` i [`packages/domain/src/edibleWeight.ts`](../../packages/domain/src/edibleWeight.ts).

## Formel

    oppgitt masse  = gram på linjen, eller ml × tetthet
    spiselig masse = oppgitt masse × spiselig andel

| Linjen | Spiselig andel |
| --- | --- |
| Avgjort av agentene (`edibleWeight`) | andelen for matvaren som passer, fra Matvaretabellen; 1 når alt spises |
| Oppskriften sier «med bein», «med skall» eller lignende | ingrediensens egen andel |
| Det samme, men andelen mangler eller er 100 % | ukjent: linjen mangler vekt |
| Alle andre linjer | vekten er alt spiselig vekt |

Vekt som er regnet ut fra et antall stykker, er alltid uten skall og bein i Matvaretabellen, og regnes ikke om.

Eksempel: 1350 g kyllingdeler med bein, uten skinn. Matvaretabellens «Kylling, lår, uten skinn, rå» (03.332) er
74 % spiselig: 1350 × 0,74 = 999 g.

## Versjoner

- **1.1.0 (28.12.2026):** vekt oppgitt med bein eller skall regnes om
  ([ADR 20261228-7bss](../adr/20261228-7bss-vekt-oppgitt-med-bein-regnes-om-til-det-som-spises.md)).
- **1.0.0:** oppgitt masse uten korreksjon. Formelen var ikke versjonert i koden.
