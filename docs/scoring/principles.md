# Skåringsprinsipper

> **Status:** Skåringsmodulen i v1 inneholder kun versjonerte **placeholder-funksjoner**.
> Det finnes ingen reell, vitenskapelig skåring ennå. Alle skårer er eksempeldata.

## Dimensjoner

Plattformen planlegger skårer for:

- `health` (helse)
- `environment` (miljø)
- `welfare` (dyrevelferd)
- `ethics` (etikk)
- `price` (pris)
- `availability` (tilgjengelighet)
- `hedonism` (nytelse)

Skåringsmodulen implementerer i v1 placeholder for `health`, `environment`, `welfare`,
`ethics` og `hedonism`. `price` og `availability` er definert i domenemodellen, men har
ennå ingen funksjon.

## Prinsipper (ikke-forhandlelige)

1. **Versjonerte formler.** Hver formel har en versjon (`formulaVersion`, f.eks.
   `health@0.1.0-placeholder`). Endres formelen, bumpes versjonen.
2. **Forklarbarhet.** Hver skår har en `ScoreExplanation` med sammendrag, faktorer,
   forbehold og hvilke `EvidenceItem` som ligger til grunn.
3. **Confidence.** Hver skår har et usikkerhetstall i `[0, 1]`.
4. **Beregnet fra grunndata.** Oppskriftsskår beregnes fra underliggende data (mengder i
   kanoniske enheter, nærings-/miljøtall, bevis) – ikke som naivt snitt av ingrediensskårer.
5. **Provenance.** Reelle skårer skal bygge på `EvidenceItem` med kilde. Ingen tall uten belegg.
6. **Tydelig merking.** Eksempel-/placeholderdata merkes med `isExampleData: true`.

## Skala

Verdier er normalisert til `[0, 100]` der høyere er bedre langs dimensjonen.
(Eksakt normalisering per dimension defineres når reelle formler innføres.)

## Veien videre (ikke implementert)

- `health`: næringsinnhold per 100 g fra kildebelagt database, vektet og normalisert.
- `environment`: livsløpsdata (kg CO2e, vann-/arealbruk), vektet etter masse.
- `welfare`: kildebelagte indikatorer, kun for relevante ingredienser.
- `ethics`: tydelig avgrenset mot helse/miljø/velferd, basert på kilder.
- `hedonism`: dokumentert metodikk for smaks-/nytelsesvurdering; typisk høy usikkerhet.
- Oppskriftsaggregering: vekting etter `canonicalQuantity`, normalisering per porsjon,
  og confidence utledet fra dekning/kvalitet på bevis.

Hver innføring av en reell formel skal dokumenteres her med versjon og begrunnelse.
