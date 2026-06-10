# Kildevurdering og beslutning: Poore & Nemecek (2018) – miljø/LCA

> **Beslutningsprotokoll.** Poore & Nemecek (2018) er **menneskelig godkjent** som kilde for
> `environment` (`approved + full`). Dette dokumentet er både beslutningsgrunnlaget og protokollen.
> Ingen scraping og ingen live API-avhengighet i runtime; numeriske LCA-tall transkriberes **manuelt**
> med eksplisitt kildehenvisning. Se `docs/source-policy/source-approval-policy.md` for flyten.

## Beslutning (protokoll)

- **Dato:** 2026-06-10
- **Beslutningstaker:** repo-eier (menneskelig review).
- **Status:** `approved` + `allowedUse: full` for `allowedForDimensions: ["environment"]`.
- **Kilde-id:** `src-poore-nemecek-2018`.
- **Referanse:** J. Poore & T. Nemecek, «Reducing food's environmental impacts through producers and
  consumers», *Science* 360(6392):987–992 (2018). DOI: 10.1126/science.aaq0216.

## Grunnlag for godkjenning

- **Fagfellevurdert** og **åpent tilgjengelig** vitenskapelig artikkel (repo-eiers vurdering).
- **Faktaopplysninger (numeriske LCA-tall) er ikke opphavsrettsbeskyttet** – tall kan gjengis så lenge
  kilden oppgis. Vi reproduserer ikke artikkelens tekst/figurer utover normal sitering.
- Metodisk transparent global sammenstilling (~38 000 gårder, ~1 600 prosessorer; fem sentrale
  indikatorer: klima, areal, vannbruk m/knapphet, forsuring, eutrofiering) – godt egnet som global
  LCA-referanse for `environment@1.0.0`.

## Avgrensning av godkjenningen

Gjelder **bare `environment`**. Ikke godkjent for nutrition, price, animal_welfare, recipe eller som
helse-/etikkmetodikk.

## Attribution-krav

- Brukerrettet tekst som viser miljøtall avledet herfra skal **oppgi Poore & Nemecek (2018)** som kilde.
- Importerte `EvidenceItem`/`SourceMetadata` skal kunne spores til artikkelen via
  `sourceRecordId = src-poore-nemecek-2018` (gjerne med side/tabell i `claim`/`notes`).

## Caveats / ved senere bruk

- **Globale snitt med stor produsentvariasjon.** Norske produksjons-, transport- og sesongforhold må
  vurderes separat; scenariohåndteringen i `environment@1.0.0` (konservativt estimat + spenn) passer
  godt til denne usikkerheten.
- Verdier legges inn **manuelt** med presis sitering – ingen API/crawling i v1.
- Enheter må normaliseres til bevis-kontrakten (`kg_co2e`/`m2_land`/`l_water`, `per_kg`).
