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
7. **Sporbarhet.** Hver `Score` bærer subjekt (`subjectType`/`subjectId`), beregningsgrunnlag
   (`basis`: per_serving/per_100g/total), `formulaVersion` og valgfri `dataVersion`. Sammen med
   `snapshotHash` på kilden gir dette reproduserbarhet.

## Skala

Verdier er normalisert til `[0, 100]` der høyere er bedre langs dimensjonen.
(Eksakt normalisering per dimension defineres når reelle formler innføres.)

## Confidence-rubrikk

Hver vurdering bærer et confidence-tall i `[0, 1]`. Det settes ut fra kildekvalitet
(`SourceMetadata.reliabilityTier`), dekning (hvor mye av grunnlaget som faktisk er belagt)
og samsvar mellom kilder:

| Intervall | Tolkning |
| --- | --- |
| 0.0–0.2 | Ingen/utilstrekkelig grunnlag (f.eks. placeholder). Skal ikke publiseres. |
| 0.2–0.5 | Svakt – enkeltkilde av lav/ukjent kvalitet, eller dårlig dekning. |
| 0.5–0.8 | Moderat – flere kilder, eller én sterk kilde med god dekning. |
| 0.8–1.0 | Sterkt – flere uavhengige høykvalitetskilder med god dekning og samsvar. |

Placeholder-skårene i v1 ligger bevisst i nederste bånd (0.1).

## Mengde, masse og tetthet

Skåring som vekter etter masse trenger ingrediensmengder i gram. Visningsenheter omregnes til
kanonisk enhet (g/ml) i domenet (ADR 0006), men volum→masse (ml→g) krever tetthet og gjøres
bevisst IKKE som en generell enhetsomregning. `@etisk-mat/scoring` har derfor et lite, forklarbart
masselag (`resolveIngredientMassGrams`, `resolveRecipeIngredientMasses`,
`estimateRecipeTotalMassGrams`):

- kanonisk `g` brukes direkte; kanonisk `ml` ganges med `Ingredient.densityGramPerMl`.
- mangler tetthet (eller ingrediens), returneres et strukturert resultat med `reason`
  (`missing_density` / `missing_ingredient`) i stedet for å kaste – slik at en skår kan forklare
  manglende dekning fremfor å feile stille.

**Provenance:** `densityGramPerMl` er et faktatall og bør ha `AttributeProvenance` (kilde/bevis)
før en tetthetsbasert masse inngår i en PUBLISERT skår. Masselaget håndhever ikke dette; det er en
forutsetning for publisering (se ADR 0007).

## Veien videre (ikke implementert)

- `health`: næringsinnhold per 100 g fra kildebelagt database, vektet og normalisert.
- `environment`: livsløpsdata (kg CO2e, vann-/arealbruk), vektet etter masse.
- `welfare`: kildebelagte indikatorer, kun for relevante ingredienser.
- `ethics`: tydelig avgrenset mot helse/miljø/velferd, basert på kilder.
- `hedonism`: dokumentert metodikk for smaks-/nytelsesvurdering; typisk høy usikkerhet.
- Oppskriftsaggregering: vekting etter masse (gram) – masselaget (`@etisk-mat/scoring`, volum→masse
  via tetthet) er på plass som byggesteg – normalisering per porsjon, og confidence utledet fra
  dekning/kvalitet på bevis.

Hver innføring av en reell formel skal dokumenteres her med versjon og begrunnelse.
