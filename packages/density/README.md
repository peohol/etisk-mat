# @etisk-mat/density

Kildebelagt tetthetslag (vekt↔volum) bygget på **FAO/INFOODS Density Database Version 2.0 (2012)**.
Gjør en oppskriftslinje i `ml` om til sporbar masse i gram (`densityGramPerMl`), med kilde.

> **Prioritet (ADR 0082/0083):** Matvaretabellen er **primær** tetthetskilde for norske varer den
> dekker (tetthet fra «1 dl = X g»-porsjonen, `mapFood.ts`). Denne FAO-pakken er **fallback** for
> varer/former Matvaretabellen ikke dekker.

## Hva pakken inneholder

- `src/fixtures/fao-infoods-density.json` – et committet, **hashet** snapshot (matvarenavn → tetthet
  i g/ml og/eller spesifikk vekt), trukket ut av `scripts/extract-density.py` fra den
  repo-eier-konverterte `sources/food_density_table.csv`.
- `src/density.ts` – oppslag (`findFaoDensityRow(s)`) og en builder `resolveSourcedDensity(...)` som
  for en ingrediens lager **verdien** (`densityGramPerMl`) PLUSS et `EvidenceItem` og en
  `AttributeProvenance` som peker på den godkjente kilden `src-fao-infoods-density`.

## Provenance og rettigheter

Tetthet er numeriske **faktatall** som gjengis med kildehenvisning til FAO/INFOODS (ADR 0082). Kilden
har ikke-kommersiell lisens (© FAO 2012); kun enkeltverdiene vi bruker gjengis, aldri prosa/figurer.
Kilden er godkjent **kun** for `density`-dimensjonen, og masse-/kildegaten
(`assessRecipePublishability` i `@etisk-mat/scoring`) håndhever det: en `densityGramPerMl` blir bare
publiserbar når den er belagt med en `density`-godkjent kilde.

## Regenerere snapshotet

```bash
python3 packages/density/scripts/extract-density.py
```

Skriver `src/fixtures/fao-infoods-density.json` på nytt med oppdatert `contentHash`. Ingen
nettverk/runtime-avhengighet – alt leses fra det committede snapshotet.
