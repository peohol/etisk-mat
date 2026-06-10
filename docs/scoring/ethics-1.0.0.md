# Etikkformel `ethics@1.0.0` (ingrediensnivå)

> **Status:** GODKJENT (repo-eier, med justerte eksponenter), implementert i `@etisk-mat/scoring`
> (`ethicsScoreV1`). Se forslaget i `proposals/04-etikk.md` og ADR 0035.

## Modell: vektet geometrisk middel med cap- og veto-regler

Etikk er **ikke** et naivt gjennomsnitt, men en regelstyrt sammenstilling av ferdige delskårer fra
`health@1.0.0`, `environment@1.0.0` og `welfare@1.0.0`. Geometrisk middel straffer lave delskårer
hardere enn aritmetisk snitt, slik at én svært dårlig dimensjon ikke kan kompenseres bort.

**Vedtatt formel** (repo-eier justerte forslagets eksponenter – dyrevelferd vektes opp fra 0.30 til
0.35, helse ned fra 0.35 til 0.30):

```
Med dyrevelferd:   Etikk = 100 × (Helse/100)^0.30 × (Miljø/100)^0.35 × (Dyrevelferd/100)^0.35
Uten (planter):    Etikk = 100 × (Helse/100)^0.50 × (Miljø/100)^0.50
```

## Cap-regler (vedtatt)

- `Dyrevelferd < 20` → etikkskår cappes til maks **25**.
- `Miljø < 15` → etikkskår cappes til maks **30**.

Utløste caps dokumenteres alltid i `caveats`.

## Etisk veto-markør

Kritiske velferdsflagg fra `welfare@1.0.0` (delskår under kritisk terskel) gir
`veto: true` med begrunnelser i resultatet (`EthicsScoreV1Result`), uavhengig av tallverdien –
alvorlige funn skal ikke skjules bak pene snitt. Vetoet er ment for skeptiker-/publiserings-gaten;
selve skåren viser det også i `caveats` («ETISK VETO»). Flere veto-kilder (avskogingsrisiko fra
miljø, svært høy dødelighet) kobles på når de respektive bevistypene innføres.

## Confidence

Geometrisk middel av delskårenes confidence med samme eksponenter – det laveste leddet veier tungt,
og en delskår uten datagrunnlag (confidence 0) gir etikk-confidence 0 med tydelig forbehold.

## Inndata-kontrakt

`ethicsScoreV1` henter **ingen** nye kilder og gjør ingen egne målinger. Inndata er ferdige
`Score`-objekter (helse + miljø) og et `WelfareScoreV1Result` (skår eller `not_applicable`).
Kontraktsbrudd kaster – det er programmeringsfeil, ikke datamangel: feil dimensjon/subjekt, og
`not_applicable` for en **animalsk** ingrediens (kategoriene kjøtt/fisk_skalldyr/egg/meieri). Det
siste hindrer at en hoppet over/feilet velferdsskåring stille gir den mildere planteformelen og
omgår velferds-cap og veto.
`evidenceIds` er tom; bevisene ligger hos delskårene. `dataVersion = "ethics-composition@1.0.0"`.
`isExampleData` smitter fra ingrediens eller delskårer.

## Utenfor skåren (vedtatt avgrensning)

Pris, tilgjengelighet og hedonisme holdes utenfor etikkskåren – de er egne dimensjoner.

## Publiserings-gate

Veto-markøren er koblet inn i provenance-/kildegaten: `assessRecipePublishability` tar et valgfritt
`ethicsVetoes`-felt, og ett eller flere veto blokkerer `publishable` med «ETISK VETO …»-caveats til
funnene er manuelt vurdert. Utelatt/tomt felt endrer ingenting (bakoverkompatibelt).

## Gjenstår

- Konkrete veto-tilstander fra miljø (avskoging over terskel) og fisk (dødelighet over terskel) når
  bevistypene finnes (forslagets åpne spørsmål 4).
- Oppskriftsaggregering for etikk (fra underliggende data, ikke snitt av ingrediens-etikk).
