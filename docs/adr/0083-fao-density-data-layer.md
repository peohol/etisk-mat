# ADR 0083: Kildebelagt tetthetslag fra FAO/INFOODS Density Database (`@etisk-mat/density`)

- Status: Akseptert
- Dato: 2026-06-15
- Relatert: ADR 0082 (`density`-dimensjon + godkjenning av `src-fao-infoods-density`), ADR 0006
  (enheter/kanonisk masse), ADR 0022 (masse-/kildegate), ADR 0074 (faktatall-mønsteret: committet,
  hashet snapshot + manuell transkripsjon). Masselaget i `@etisk-mat/scoring`.

## Kontekst

ADR 0082 registrerte og godkjente FAO/INFOODS Density Database for `density`, men hentet ingen data.
For at en `ml`-linje skal kunne bli en sporbar masse i gram, trenger en ingrediens en
`densityGramPerMl` som er **belagt** med den godkjente kilden. Repo-eier konverterte PDF-tabellen til
`sources/food_density_table.csv` (PDF-en selv er ikke maskinlesbar – subset-fonter).

## Beslutning

### 1. Ny pakke `@etisk-mat/density` (samme mønster som `@etisk-mat/impact`)

- `scripts/extract-density.py` trekker ut et committet, **hashet** snapshot
  (`src/fixtures/fao-infoods-density.json`) fra CSV-en: matvarenavn → tetthet (g/ml) og/eller
  spesifikk vekt, med FAO-seksjonen som kontekst. Kun faktatall; ingen prosa/figurer.
- `src/density.ts` gir oppslag (`findFaoDensityRow(s)`) og en builder `resolveSourcedDensity(...)`
  som for en ingrediens produserer **verdien** (`densityGramPerMl`) PLUSS et `EvidenceItem` og en
  `AttributeProvenance` som peker på `src-fao-infoods-density`.

### 2. `resolveRowDensity`: g/ml foretrekkes, spesifikk vekt som fallback

En rad uten direkte g/ml, men med spesifikk vekt, bruker spesifikk vekt (for matvarer ≈ g/ml) og
markerer `basis: "specific_gravity"` med lavere default-confidence (0.8 mot 0.9). Rader med kun
intervall gir ingen entydig verdi (builderen kaster). Tvetydige navn (samme matvare i flere
seksjoner med ulik verdi) kaster og ber om en mer spesifikk beskrivelse.

### 3. Ny evidens-enhet `g_per_ml`

`EvidenceValueUnit` får `g_per_ml` (basis `absolute`), slik at et tetthetsbevis er fullt strukturert
i stedet for å bruke `unknown` + fritekst.

## Kildeprioritet: Matvaretabellen primær, FAO fallback (repo-eier 2026-06-15)

Matvaretabellen oppgir alt tetthet via «1 dl = X g»-porsjonen (utledet i `mapFood.ts`) og er en
norsk, allerede godkjent kilde. Den er derfor **primær** tetthetskilde for varer den dekker;
Matvaretabellen er nå godkjent også for `density` (se review-doc + `src-matvaretabellen`). FAO/INFOODS
(`@etisk-mat/density`) er **fallback** for varer/former Matvaretabellen ikke dekker (rene væsker,
internasjonale varer, eller uten «dl»-porsjon). Eksempel: rapsolje belegges fra Matvaretabellen
(1 dl = 90 g ⇒ 0,90 g/ml), ikke FAO.

## Konsekvenser

- Tetthetsverdier er nå et committet, kildebelagt datasett (638 rader) med en builder som gjør dem
  publiserbare gjennom masse-/kildegaten (verifisert ende-til-ende i `density.test.ts` mot den ekte
  registeroppføringen) – tilgjengelig som **fallback** etter Matvaretabellen.
- Ingen nettverk/runtime-avhengighet; snapshotet regenereres deterministisk fra CSV-en.
- Selve **ingrediens→kilde-mappingen** (hvilke ingredienser som får tetthet/standardvekt) gjøres der
  ingredienser opprettes (Matvaretabellen-import + pipelinen), med FAO som fallback.
