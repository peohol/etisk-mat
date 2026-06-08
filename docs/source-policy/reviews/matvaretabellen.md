# Kildevurdering og beslutning: Matvaretabellen (ernæringskilde)

> **Beslutningsprotokoll.** Matvaretabellen er **menneskelig godkjent** som kilde for `nutrition`
> (`approved + full`). Dette dokumentet er både beslutningsgrunnlaget og protokollen for beslutningen.
> **Ingen data er importert ennå**, ingen tilkobling/scraping er gjort, og godkjenningen gjelder
> **kun `nutrition`**. Se `docs/source-policy/source-approval-policy.md` for vurderingsflyten.

## Beslutning (protokoll)

- **Dato:** 2026-06-08
- **Beslutningstaker:** repo-eier (menneskelig review).
- **Status:** `approved` + `allowedUse: full` for `allowedForDimensions: ["nutrition"]`.
- **Grunnlag (lest av menneske på `https://www.matvaretabellen.no/api/`):**
  - Data kan trygt **mellomlagres**.
  - Matvaretabellen **ber om å bli oppgitt som kilde** ved bruk (kildeangivelse forventes).
  - **Årlige oppdateringer** med få/ingen endringer ellers → en snapshot-strategi er praktisk.
  - Alle matvarer kan hentes fra **`foods`-endepunktet** → kontrollert import er teknisk mulig.

### Avgrensning av godkjenningen

Godkjenningen gjelder **bare `nutrition`**. Matvaretabellen er **ikke** godkjent for:

- miljø (`environment`),
- pris (`price`),
- dyrevelferd (`animal_welfare`),
- oppskrifter (`recipe`),
- etikk (`ethics`).

Den er heller **ikke** en helseskåringsmetodikk – den gir næringstall som er *inputdata* til en
separat, versjonert scoringmodell.

### Attribution-krav

- Brukerrettet tekst skal **oppgi Matvaretabellen som kilde** for næringsdata.
- Senere importerte `EvidenceItem`/`SourceMetadata` skal kunne **spores til Matvaretabellen**
  (via `sourceRecordId` = `src-matvaretabellen`).

### Snapshot-strategi (ved senere import)

Lagre per importert verdi/rad via `SourceMetadata`:

- `retrievedAt` (hentetidspunkt),
- `sourceVersion` (utgave/år hvis tilgjengelig),
- `snapshotHash` (hash av rårespons eller normalisert rad),
- `url`/endepunkt (original kilde),
- matvare-id fra Matvaretabellen (for sporbar mapping).

### Gjenstående tekniske krav før dataimport

- [ ] Importplan for 3–5 ingredienser (kontrollert testimport)
- [ ] Mappingstrategi fra Matvaretabellen-matvarer til egne `Ingredient`-id-er
- [ ] `AttributeProvenance`/`EvidenceItem` per næringsverdi (per 100 g, med kilde)
- [ ] Test av publiserbarhetsgaten med Matvaretabellen som reell `approved` kilde

## Kort konklusjon

- **Status:** `approved + full` for `nutrition` (besluttet 2026-06-08).
- **Ikke** brukt for miljø, pris, dyrevelferd, oppskrifter eller etikk.
- Import er **ikke** implementert; neste steg er en kontrollert testimport.

## Kildeidentitet

- **Navn:** Matvaretabellen.
- **Utgiver/ansvarlig:** Mattilsynet og Helsedirektoratet, faglig drift ved Universitetet i Oslo
  (Avdeling for ernæringsvitenskap).
- **URL-er:** nettsted `https://www.matvaretabellen.no`; API/dokumentasjon
  `https://www.matvaretabellen.no/api/`.
- **Relevante endepunkter:** `foods` (alle matvarer) med næringsverdier per 100 g. Eksakt format og
  felter verifiseres ved import.
- **Geografisk relevans:** Norge.

## Teknisk egnethet

- **API:** offentlig API (JSON) med `foods`-endepunkt; egnet for kontrollert import.
- **Stabile id-er:** Matvaretabellen bruker matvarekoder/-id-er; brukes som sporbar nøkkel i mapping.
  Stabilitet mellom utgaver bekreftes ved import.
- **Kilde-/beregningsinformasjon:** tabellen oppgir tradisjonelt kilde/metode bak verdier; føres
  videre i `EvidenceItem`/`AttributeProvenance` ved import.
- **Versjonering:** API-et er ikke eksplisitt versjonert (caveat) – håndteres via snapshot/hash.
- **Oppdatering:** årlig utgave; få/ingen endringer ellers → snapshot-strategi er robust.
- **Mellomlagring:** tillatt (vurdert ut fra API-teksten).

## Faglig egnethet

- **Norske matvarer:** godt egnet – nasjonal norsk matvaredatabase.
- **Næringsdata per 100 g:** ja (`EvidenceItem` med `valueBasis: "per_100g"`).
- **Per-porsjon-beregninger:** egnet som inputdata til `estimateRecipeNutrientsPerServing`.
- **Helseskår:** kun inputdata, ikke en helsevurdering; krever separat, versjonert scoringmetodikk.

## Lisens/bruksrett (vurdert)

- **Bruk:** tillatt, med **kildeangivelse** (per API-teksten).
- **Mellomlagring:** tillatt.
- **Kommersiell bruk / redistribusjon:** ikke utvidet her utover det API-teksten dekker; vis
  avledede næringsverdier med tydelig kildeangivelse. Ved tvil om bredere bruk innhentes ytterligere
  avklaring.
- **Konklusjon:** tilstrekkelig klart for `approved + full` for `nutrition`, med kildeangivelse.

## Besluttet `allowedUse`

- **`full`** for `nutrition` (besluttet). Andre dimensjoner: ikke godkjent.

## Caveats

- API-et er ikke eksplisitt versjonert.
- Data oppdateres årlig.
- Matvaretabellen skal oppgis som kilde ved bruk.
- Snapshot/hentetidspunkt/hash må lagres ved senere import.
- Mapping fra Matvaretabellen-matvarer til egne `Ingredient`-id-er må reviewes.
- Næringsdata er inputdata, ikke direkte helseskår.
- Godkjenningen gjelder bare `nutrition`.
