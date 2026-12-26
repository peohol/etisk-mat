# Kildevurdering og beslutning: Matvaretabellen (ernæringskilde)

> **Beslutningsprotokoll.** Matvaretabellen er **menneskelig godkjent** som kilde for `nutrition`
> (`approved + full`, 2026-06-08) og – som en utvidelse – for `density` (tetthet/vekt-volum,
> 2026-06-15; se «Kontrollert utvidelse til density» under). Dette dokumentet er både
> beslutningsgrunnlaget og protokollen. En **liten, kontrollert testimport** av fem ingredienser er
> gjennomført (se «Kontrollert testimport» under); det er **ingen fullimport**, ingen scraping og
> ingen live API-avhengighet i runtime. Se `docs/source-policy/source-approval-policy.md` for
> vurderingsflyten.

## Beslutning (protokoll)

- **Dato:** 2026-06-08
- **Beslutningstaker:** repo-eier (menneskelig review).
- **Status:** `approved` + `allowedUse: full` for `allowedForDimensions: ["nutrition", "density"]`
  (nutrition 2026-06-08; density 2026-06-15).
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

### Tekniske krav før dataimport (oppfylt av testimporten)

- [x] Importplan for 3–5 ingredienser (kontrollert testimport) – se «Kontrollert testimport» under.
- [x] Mappingstrategi fra Matvaretabellen-matvarer til egne `Ingredient`-id-er (eksplisitt tabell).
- [x] `AttributeProvenance`/`EvidenceItem` per næringsverdi (per 100 g, med kilde).
- [x] Test av publiserbarhetsgaten med Matvaretabellen som reell `approved` kilde.

## Kontrollert testimport (gjennomført 2026-06-08)

En **liten, kontrollert testimport** er gjennomført som første steg. Koden ligger i pakken
`@etisk-mat/matvaretabellen` (`packages/matvaretabellen/`) og er bevisst avgrenset: **ikke** en
fullimport, **ikke** hele tabellen i repoet, **ingen** live API-avhengighet i runtime, **ingen**
Supabase, og **kun** `nutrition`. Importen kan reviewes på en intern admin/dev-side (se
«Admin/dev-review-side» under; ADR 0023).

### Valgte ingredienser (generiske/rå basisvarer)

Ved tvetydige treff er den mest generiske/rå basisvaren valgt:

| Matvarekode | Matvaretabellen-navn | → Ingrediens (`id`)   | Kategori  | Begrunnelse                                    |
| ----------- | -------------------- | --------------------- | --------- | ---------------------------------------------- |
| `05.003`    | Havregryn            | `ing-mvt-havregryn`   | korn      | Generisk; ikke «økologiske»/sammensatte retter. |
| `06.036`    | Gulrot, norsk, rå    | `ing-mvt-gulrot`      | grønnsak  | Rå basisvare; ikke kokt/importert/fryst.        |
| `06.184`    | Linser, røde, tørre  | `ing-mvt-rode-linser` | belgfrukt | Tørr basisvare; ikke hermetisk.                 |
| `06.704`    | Tofu                 | `ing-mvt-tofu`        | annet     | Naturell; ikke røkt/silke. Bearbeidet soyaprodukt uten egen kategori → «annet». |
| `08.235`    | Rapsolje             | `ing-mvt-rapsolje`    | fett_olje | Generisk; ikke merkevare (kaldpresset).         |

### Hvordan rådata ble hentet

API-kall er gjort **kun én gang** i denne PR-en, manuelt, for å lage snapshotet:

```
curl -o /tmp/foods.json   https://www.matvaretabellen.no/api/nb/foods.json
curl -o /tmp/sources.json https://www.matvaretabellen.no/api/nb/sources.json
```

`scripts/buildSnapshot.ts` leser disse **lokale** filene (det gjør selv ingen nettverkskall), plukker
ut de fem matvarene, beholder nok råstruktur til at mappingen er etterprøvbar (matvarekode,
`foodGroupId`, energi/kalorier og de mappede næringskonstituentene med Matvaretabellens egne
`sourceId`-koder), og skriver `fixtures/matvaretabellen-test-snapshot.json`.

### Hvorfor dette ikke er en fullimport

- Bare 5 av ~2100 matvarer er tatt med, og kun de næringsfeltene domenet har enheter for.
- Snapshotet er en statisk fixture; web-/worker-runtime gjør ingen API-kall.
- Importen produserer `needs_review`-ingredienser (ikke `published`, ikke eksempeldata), og de er
  bevisst ikke koblet inn i brukerflaten ennå.

### Mapping og enheter

- Eksplisitt enhetsmapping (`nutrientMapping.ts`): `kcal`←`calories`, `kJ`←`energy`,
  `g_protein`←`Protein`, `g_fat`←`Fett`, `g_carbohydrate`←`Karbo`, `g_fiber`←`Fiber`,
  `g_saturated_fat`←`Mettet`, `g_salt`←`NaCl`, og totalt sukker `Mono+Di`. **Sukker-skille
  (ADR 0100):** `Mono+Di` (totalt sukker) mappes nå til BÅDE `g_total_sugar` (kanonisk, brukt av
  `health@1.2.0`) og `g_sugar` (legacy-alias, bakoverkompatibelt) – ti enheter per ingrediens.
  **Tilsatt sukker** (`Sukker` → `g_added_sugar`) og **mikronæringsstoffer** (`mg_*`/`µg_*`) importeres
  nå som VALGFRIE konstituenter (`OPTIONAL_NUTRIENT_MAPPING`, ADR 0100): de emiteres per ingrediens der
  kilden har dem (varierer; aldri antatt 0). Snapshotet ble beriket via `enrichSnapshot.ts` mot lokalt
  nedlastet `foods.json`/`sources.json` (samme kontrollerte mønster: ingen runtime-API, kun
  strukturerte fakta). Verifiserte ekte nutrientId-er/enheter: Vit A som RAE (µg RAE), Vit E som
  mg-ATE; `Sukker` = tilsatt sukker (distinkt fra `Mono+Di` = totalt). Tilsatt sukker antas aldri =
  totalt; mangler det, brukes totalt sukker som proxy med caveat/lavere confidence.
- Hver verdi blir et `EvidenceItem` (per 100 g, `valueBasis: per_100g`, kilde `src-matvaretabellen`,
  `retrievalMethod: api`, `reliabilityTier: high`, `snapshotHash` + `retrievedAt`, confidence 0.85)
  og en `AttributeProvenance` (`attribute: nutrition.per100g.<enhet>`) som knytter faktatallet til
  sitt bevis.
- **Dimensjonsnyanse:** `EvidenceItem.dimension` er en `ScoreDimension` (helse/miljø/…), ikke en
  `SourceDimension`. Næringstall er inputdata til helseskår og bæres derfor som `health` – det er også
  dimensjonen `estimateRecipeNutrientsPerServing` leser. KILDE-godkjenningen skjer separat mot
  `SourceDimension` `nutrition` via `assessEvidenceSourceApproval`. («nutrition» finnes ikke i
  `ScoreDimension`, så det kan ikke settes på `EvidenceItem.dimension`.)

### Hvordan `snapshotHash` ble beregnet

`snapshotHash` (per rad) = `sha256:<hex>` over en **kanonisk JSON** av radens `raw`-objekt: rekursivt
alfabetisk sorterte objektnøkler, og konstituenter sortert på `nutrientId`, slik at hashen er
uavhengig av nøkkel-/feltrekkefølge. Funksjonen `computeSnapshotHash` (`snapshotHash.ts`) brukes både
ved generering og i test (som gjenberegner hashen fra lagret `raw` og sammenligner). Hashen dekker
ikke `retrievedAt`, så den er stabil ved ny generering så lenge kildedataene er uendret.

### Hvordan Matvaretabellen skal attribueres senere

- Brukerrettet tekst som viser disse næringsverdiene skal **oppgi Matvaretabellen som kilde**.
- Hvert bevis bærer `source.sourceRecordId = src-matvaretabellen`, `title`, `url` (foods-endepunktet),
  `publisher`, lisens og `snapshotHash`, slik at verdien kan spores tilbake til kilden og utgaven.
- Snapshotet lagrer i tillegg Matvaretabellens egne `sourceId`-koder (med beskrivelser i
  `_meta.sourceCodes`) for finkornet analytisk sporbarhet.

### Admin/dev-review-side

Importen kan kontrolleres på den interne siden **`/admin/matvaretabellen-import`** (Server Component;
ingen DB, ingen API-kall, ingen publisering). Den viser:

- oversikt: antall ingredienser/`EvidenceItem`/`AttributeProvenance`, kilde, `sourceRecordId`,
  `retrievedAt`, fullimport = nei, og kildegate-status for `nutrition`;
- per ingrediens: kanonisk navn, Matvaretabellen-navn, matvarekode, intern `Ingredient`-id, kategori,
  status, `isExampleData`, mapping-begrunnelse, `snapshotHash` og `retrievedAt`;
- næringspanel per 100 g: verdi, `EvidenceItem`-id, Matvaretabellen-kildekode, confidence og om
  `AttributeProvenance` finnes;
- et felles kilde-/provenance-panel (tittel, utgiver, lisens/attribusjon, `retrievalMethod`,
  `reliabilityTier`, `sourceVersion`, caveats);
- en kildegate-demo (`nutrition` → publiserbar, `environment` → ikke) og en næringsaggregator-demo
  (100 g havregryn, 1 porsjon).

Pakken konsumeres av både `apps/web` (review-siden) og – senere – `apps/worker` (importkjøring); se
ADR 0023 for hvorfor importen ble flyttet ut av `apps/worker` til en delt pakke.

### Repository-persistens (forberedt, ikke live)

Importen kan nå sendes gjennom det eksisterende repository-laget via `persistMatvaretabellenImport`
(`@etisk-mat/repository`, `src/import/matvaretabellen.ts`). Den er lagringsuavhengig: den tar inn
`Repository<T>`-porter (in-memory i test, Supabase senere), validerer mot domeneskjema, sjekker
importinvarianter (ikke `published`, ikke eksempeldata, bevis peker på Matvaretabellen) og referansen
til kilden (`src-matvaretabellen` må finnes – den opprettes ikke), og skriver i avhengighetstrygg
rekkefølge **EvidenceItem → Ingredient → AttributeProvenance**. Den støtter `dryRun`, er idempotent
(`upsert`) og returnerer et strukturert resultat (created/updated/skipped + caveats + errors).

- **Verifisert mot ephemeral Postgres (ADR 0025):** importen er nå skrevet gjennom de EKTE
  `Supabase*Repository`-klassene mot en ephemeral Postgres (samme `postgres:16`-service som
  migrasjonsjobben), via tynne `pg`-backede stores som kaller de SAMME RPC-funksjonene/tabellene.
  Tilkobling som `postgres`-superbruker speiler service-role (`BYPASSRLS`) server-side, så vi unngår
  PostgREST/JWT. Verifiserer repository-laget + RPC-SQL + skjema/constraints; de tynne HTTP-adapterne er
  fortsatt fake-enhetstestet.
- **`source_snapshots` før `evidence_items`:** EvidenceItem-repoet validerer mot det LAGREDE snapshotet
  (ikke embedded `source`), så seed-funksjonen seeder `SourceRecord` → `source_snapshots` → persist.
- **Fixture-id → UUID:** produksjonsskjemaet har `uuid`-kolonner, så testimportens lesbare id-er remappes
  deterministisk til UUIDv5 (`createFixtureIdToUuidMapper`) før skriving. Stabilt → idempotent.
- **Live Supabase er fortsatt ikke koblet til:** ingen secrets, ingen API-kall, kun ephemeral Postgres i
  test (egen CI-jobb `supabase-import`). En live seed mot et dev-Supabase-prosjekt er et senere steg.
- **Admin-siden** kobler ikke web til repository-laget: persistens verifiseres i tester (å vise en
  dry-run i web ville dratt inn Supabase-klienten – bevisst utelatt).

#### ProvenanceRun (sporing av importen som én kjøring)

Importen kan spores som **én `ProvenanceRun`** av den **generelle, kilde-agnostiske** typen
`source_import` (ADR 0024). Vi la bevisst ikke til en `matvaretabellen_import`-type – kildekonteksten
ligger i `notes`/`inputHash`/`outputHash`, ikke i typevokabularet.

- `buildMatvaretabellenImportProvenanceRun()` (`@etisk-mat/matvaretabellen`) bygger en gyldig kjøring
  (`status: succeeded`, `createdBy: system`). `inputHash` er en deterministisk hash av kildesnapshotet;
  `outputHash` er en deterministisk hash av de produserte objektene – **sorterte** ingrediens-/bevis-/
  attributt-id-er + snapshot-hasher + `sourceRecordId` + antall (via `computeSnapshotHash`), uten
  ustabil rekkefølge. Kjøringens `evidenceIds`/`sourceIds` holdes **tomme**: kjøringen skrives først,
  og Supabase-repoet referansesjekker disse, så populerte forover-referanser ville gitt en FK-syklus –
  koblingen bæres i stedet av `provenanceRunId` på entitetene (og bevis-id-ene inngår i `outputHash`).
- `attachProvenanceRunToMatvaretabellenImport(import, runId)` returnerer en ny kopi (ingen mutasjon) der
  `provenanceRunId` er satt på `Ingredient`/`EvidenceItem`/`AttributeProvenance`.
- `persistMatvaretabellenImport` tar valgfritt `provenanceRun` + et `provenanceRuns`-repo og skriver
  kjøringen **før** de øvrige entitetene, med konsistenssjekk av `provenanceRunId`. Uten kjøring
  fungerer flyten som før (med caveat). `/admin/matvaretabellen-import` viser run-id + input/outputHash.
- Fortsatt **ingen live Supabase/Inngest**; alt er verifisert in-memory + `next build`.

### Gjenstår før en større import

- [ ] **Mappingreview:** menneskelig gjennomgang av matvare→ingrediens-valg, navn og kategorier.
- [ ] **Importkommando/workflow:** ta `build-ingredient`-workflowen i bruk (Inngest), ikke et engangsskript.
- [~] **DB-persistens:** `persistMatvaretabellenImport` skriver via repository-laget, verifisert mot
      **ephemeral Postgres** gjennom de EKTE Supabase-repositoryene (ADR 0025): seeder `SourceRecord` →
      `source_snapshots`, skriver `ProvenanceRun` først, og er idempotent. En **guarded dev-seed** er nå
      forberedt (`pnpm seed:matvaretabellen:test`, standard dry-run; krever eksplisitt opt-in og er
      blokkert mot produksjon) med runbook `docs/runbooks/seed-matvaretabellen-dev.md`. Gjenstår: faktisk
      **live** kjøring – repo-eier kjører seeden manuelt mot et dev-prosjekt etter at Supabase-env er satt
      opp (service-role-credentials utenfor repoet).
- [ ] **UI-visning:** vise næringsdata med tydelig kildeangivelse i brukerflaten.
- [ ] **Publiserbarhetsgate i faktisk brukerflyt:** koble `assessEvidenceSourceApproval` + livssyklusport
      inn der data faktisk publiseres (i dag kun verifisert i test).

## Kort konklusjon

- **Status:** `approved + full` for `nutrition` (besluttet 2026-06-08).
- **Ikke** brukt for miljø, priser, dyrevelferd, oppskrifter eller etikk. Spiselig andel brukes når pris
  per kilo regnes om til spiselig vekt (se «Spiselig andel» under).
- Implementert som en **kontrollert testimport** med delt pakke, admin-review-side og en
  repository-persistens-orchestrator. Importen er verifisert skrevet gjennom de EKTE Supabase-
  repositoryene mot **ephemeral Postgres** (ADR 0025), og en **guarded dev-seed** er forberedt
  (`pnpm seed:matvaretabellen:test`, standard dry-run; runbook i `docs/runbooks/`). **Live Supabase er
  ikke koblet til.** Neste steg: manuell dev-seed mot et dev-prosjekt, Inngest-workflow eller
  brukerrettet UI-shell.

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

## Kontrollert utvidelse 2026-06-13 (ADR 0058)

Snapshoten ble utvidet fra 5 til 22 matvarer ved en ny **kontrollert henting** fra det godkjente
API-et (`foods.json`/`sources.json`, lastet ned lokalt én gang – ingen runtime-avhengighet), for å
dekke ingrediensene i den første reelle oppskriftsimporten (lasagne). Lisensen tillater dette
(«Bruk tillatt med kildeangivelse; mellomlagring tillatt»). De opprinnelige 5 radene er bevart
byte-identisk (retrievedAt 2026-06-08); de 17 nye har retrievedAt 2026-06-13. Hver matvare er
håndplukket med begrunnelse i `INGREDIENT_SELECTION`. Fortsatt KUN `nutrition`, fortsatt ikke en
fullimport.

## Kontrollert utvidelse til density 2026-06-15 (ADR 0082/0083)

Godkjenningen er utvidet med dimensjonen **`density`** (tetthet/vekt-volum). Bakgrunn: Matvaretabellen
oppgir for mange matvarer en **«1 dl = X g»-porsjon**, som entydig gir tetthet i g/ml (1 dl = 100 ml ⇒
`densityGramPerMl = X/100`). Dette utledes allerede i `mapFood.ts` (`resolvePortionMassFacts`), med
`EvidenceItem` + `AttributeProvenance` belagt mot Matvaretabellen – samme kilde, samme lisens som
næringstallene. Eksempel: Rapsolje (matvare `08.235`) har 1 dl = 90 g ⇒ **0,90 g/ml**.

- **Beslutning:** repo-eier, 2026-06-15. `allowedForDimensions` utvidet til `["nutrition", "density"]`.
- **Prioritet (ADR 0082/0083):** Matvaretabellen er **primær** tetthetskilde for norske varer den
  dekker. **FAO/INFOODS Density Database** (`src-fao-infoods-density`, `@etisk-mat/density`) er
  **fallback** for varer/former Matvaretabellen ikke dekker (pure liquids, internasjonale varer, eller
  uten «dl»-porsjon).
- **Avgrensning:** tetthet settes KUN ved en entydig «dl»-porsjon. Lisensen dekker dette (samme bruk
  med kildeangivelse som næringsdata).
- **Gate:** masse-/kildegaten (`assessRecipePublishability`) krever at en `densityGramPerMl`-provenance
  kommer fra en `density`-godkjent kilde; denne utvidelsen er det som gjør Matvaretabellens
  tetthetsverdier publiserbare.

## Spiselig andel 2026-12-26 (issue #645)

Matvaretabellen oppgir hvor stor del av en hel matvare som er spiselig (`ediblePart`, prosent med kildekode).
Prisberegningen bruker andelen til å regne butikkprisen for en hel vare om til pris per spiselig kilo
([ADR 20261226-v3f7](../../adr/20261226-v3f7-pris-per-spiselig-kilo.md)). Selve prisene kommer fortsatt fra
Kassalapp.

- **Grunnlag:** samme kilde, API og lisens som næringstallene. Peders regel i #645 krever andelen fra en
  godkjent kilde.
- **Omfang:** ett felt for alle matvarene, hentet i ett kall med
  `pnpm --filter @etisk-mat/matvaretabellen acquire-edible-part` og lagret i
  `packages/matvaretabellen/src/fixtures/matvaretabellen-edible-part.json` med tidspunkt og kildekoder. Det
  er ikke en fullimport av næringstall.
- **Mangler:** matvarer uten verdi står i `foodsWithoutValue` og regnes som ukjent, aldri 100 %.

## Datainnhentingsagent 2026-06-14 (ADR 0073)

Innhentingen er nå automatisert som en agent/CLI (`pnpm --filter @etisk-mat/matvaretabellen acquire`)
som henter LIVE fra det samme godkjente API-et og føyer én ny matvare til korpuset om gangen
(snapshot-rad + mapping, begge committet). Samme regler som over: identifiserende User-Agent, kun
strukturerte næringsfakta (aldri prosa/bilder), ingen systematisk tømming – kun de ingrediensene
oppskriftsimporten trenger. Matcheren auto-henter bare tydelige basisvare-treff; usikre treff må en
operatør bekrefte med `--food-id`, og mappingen reviewes (status `needs_review`). Fortsatt KUN
`nutrition`, fortsatt ikke en fullimport (maks-tak håndhevet i `Snapshot`-skjemaet). Første
agent-hentede matvare: squash (06.085), retrievedAt 2026-06-14.

Når en hentet rad bruker en Matvaretabellen-kildekode som ennå ikke er i snapshotens
`_meta.sourceCodes`, henter agenten også kildekode-beskrivelsen fra det godkjente `sources.json`
(samme API, samme regler) og legger den til – slik at provenansen for hver næringsverdi er komplett.
Mangler beskrivelsen, avbrytes innhentingen.
