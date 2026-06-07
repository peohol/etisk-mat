# Persistens-audit (Fase 9A)

- Dato: 2026-06-07
- Omfang: hele persistens-/repository-laget etter Fase 8 (`packages/repository/src/supabase/*`,
  `supabase/migrations/*`, og tilhørende dokumentasjon/ADR/TODO).
- Mål: finne inkonsistenser, manglende tester, duplisert logikk og dokumentasjonsavvik. **Ingen
  ny funksjonalitet.** Kun små, åpenbare avvik er rettet i denne PR-en; større funn er lagt i TODO.

## Resultat: bygg/test

- `pnpm lint` – ren (eslint, flat config).
- `pnpm typecheck` – ren (`tsc --noEmit` i alle pakker).
- `pnpm test` – **162 tester grønne** (22 testfiler).

## Sjekkliste og funn

### 1. Migrasjoner kan kjøres manuelt på tom database (rekkefølge)

Verifisert ved gjennomlesing i tidsstemplet rekkefølge. Alle FK-referanser peker «bakover» til
tabeller som er opprettet i en tidligere (eller samme) migrasjon:

| Migrasjon | Lager | FK-avhengigheter (alle finnes før) |
|---|---|---|
| `…120000_source_records` | `source_records` | – |
| `…130000_source_snapshots_evidence_items` | `source_snapshots`, `evidence_items` | `source_records` |
| `…140000_ingredients` | `ingredients`, `ingredient_evidence`, `ingredient_aliases` | `evidence_items`, `source_snapshots` |
| `…150000_ingredient_rpc` | RPC for ingrediens+bevis | `ingredients`, `ingredient_evidence` |
| `…160000_recipes` | `recipes`, `recipe_ingredients` + RPC | `source_snapshots`, `ingredients` |
| `…170000_provenance_runs` | `provenance_runs`, `agent_steps`, `agent_outputs`, join-tabeller + RPC | `source_snapshots`, `evidence_items` |
| `…180000_scores` | `scores` | `provenance_runs` |
| `…190000_attribute_provenance` | `attribute_provenance` + join-tabeller + RPC | `provenance_runs`, `evidence_items`, `source_snapshots` |
| `…200000_entity_provenance_run_id` | nullable `provenance_run_id` på 3 tabeller; oppdaterer ingrediens-/oppskrift-RPC | `provenance_runs` |

**Idempotens:** `create table if not exists`, `create or replace function`,
`create index if not exists`, `add column if not exists` og grants/revokes er alle trygge å kjøre
flere ganger. **Funn: ingen.** Migrasjonene kan kjøres i rekkefølge på en tom database.

### 2. RPC-funksjoner har riktig EXECUTE-policy

Alle SECURITY INVOKER-funksjoner – inkludert hjelpefunksjoner – har `revoke execute … from public`
og `grant execute … to service_role`:

- `insert/upsert_ingredient_with_evidence`, `insert/upsert_recipe_with_ingredients`,
  `insert/upsert_provenance_run`, `insert/upsert_attribute_provenance`.
- Hjelpere: `jsonb_to_text_array`, `_replace_provenance_children`,
  `_replace_attribute_provenance_children`.
- `…200000` re-asserterer grants for ingrediens-/oppskrift-RPC etter `create or replace`.

**Funn: ingen.** Verken `anon` eller `authenticated` kan kalle funksjonene; kun `service_role`.

### 3. Repository-kontrakt: validate → UUID-policy → referansesjekk → DB

Alle repositoryer følger samme grunnform: `save`/`upsert` tar `unknown`, validerer mot Zod
(`validate`/`RepositoryValidationError`), håndhever UUID-policy på id-er som treffer `uuid`-kolonner,
gjør eventuelle referansesjekker, og skriver via en injisert port. `clear()` er bevisst ikke støttet
overalt. **Funn:** referanse-eksistenssjekken er *inkonsistent* mellom repos (se «Funn for neste
PR» §1) – ikke en korrekthetsfeil (DB-FK håndhever), men ulik kontrakt og feilmelding.

### 4. read-id-guard der id brukes mot uuid-kolonne

`findById`/`getById`/`delete` kortslutter id-er som ikke tilfredsstiller policyen (ikke-UUID i
produksjon) før de treffer en `uuid`-kolonne, i alle repos. `IngredientAlias.listByIngredient`
har samme vakt på `ingredientId`. Polymorfe `subjectId` brukes ikke til oppslag (kun lagring), så de
trenger ingen lese-vakt. **Funn: ingen.**

### 5. Duplikathåndtering

Alle `insert`-adaptere mapper Postgres unique-violation (`23505`) til `DuplicateEntityError`;
`upsert` gjør det ikke (korrekt). **Funn: ingen.**

### 6. Server-only klient / sikkerhet

`createSupabaseServerClient` leser env ved kall (ikke import), kaster `RepositoryError` ved
manglende variabler, slår av sesjon/refresh, og er dokumentert som server-only. Ingen treff på
`createSupabaseServerClient`/`SUPABASE_SERVICE_ROLE_KEY` i `apps/`. `.env.example` finnes. RLS er
aktivert (uten policyer) på alle tabeller ⇒ kun service-role har tilgang. **Funn: ingen.**

### 7. Dokumentasjon / ADR / TODO mot faktisk kode

**Funn (rettet i denne PR-en):** `docs/architecture/database-schema.md` hadde drevet fra de
faktiske migrasjonene. Se neste seksjon. ADR-ene (0011–0019) er punkt-i-tid-vedtak og er korrekte;
0018/0019 dokumenterer bevisste avvik fra 8A-skissen. TODO-statusene stemte med koden.

## Hva som ble fikset (små, åpenbare avvik)

Alle i `docs/architecture/database-schema.md` (migrasjonene er autoritative; doc-en var utdatert):

1. **Status-banner** sa «ikke kjørbare migrations, ingen Supabase-klient, ingen env-verdier».
   Oppdatert til å reflektere at migrasjoner, `client.ts` og `.env.example` finnes (Fase 8B).
2. **`recipe_ingredients`** viste surrogat `id uuid primary key` + nullable `position int`. Rettet
   til komposittnøkkel `(recipe_id, position)` uten surrogat-id og `position integer not null`
   (slik migrasjonen faktisk er).
3. **`provenance_runs`** viste inline `source_ids uuid[]`/`evidence_ids uuid[]`. Fjernet; disse er
   normalisert til join-tabellene `provenance_run_sources`/`provenance_run_evidence` (lagt inn i doc).
4. **`agent_steps`** viste `step_order int`. Rettet til `position integer not null`.
5. **`agent_outputs`** viste nullable `provenance_run_id`, manglet `position`/`default
   gen_random_uuid()`, brukte `array_length(...) is null` (mot egen konvensjon), og hadde en
   `agent_outputs_belongs_to_run_or_step`-CHECK som ikke finnes i migrasjonen. Rettet til å matche
   migrasjonen (`not null`, `position`, `cardinality(...) = 0`, ingen ekstra CHECK).

## Funn for neste PR (ikke implementert her)

1. **Harmonisér referanse-eksistenssjekk (kontrakt-konsistens).** I dag pre-sjekker
   `EvidenceItem` (snapshot + approved + run), `Score` (run) og `AttributeProvenance`
   (evidence + source + run) at refererte rader finnes, mens `Ingredient` (evidenceIds),
   `Recipe` (ingredientId) og `ProvenanceRun` (sourceIds/evidenceIds) stoler på DB-FK (atomisk via
   RPC). Begge er trygge, men gir ulik feil (pen `RepositoryError` vs. innpakket FK-feil). Beslutning
   trengs: enten (a) dokumentér eksplisitt «FK er håndhevingspunktet for join-mål; pre-sjekk kun der
   en dedikert checker finnes», eller (b) pre-sjekk overalt. Arkitektonisk.
2. **Samle `provenanceRunExists`-portene.** `ScoreReferenceChecker` og
   `ProvenanceRunReferenceChecker` er strukturelt identiske, og `AttributeReferenceChecker` har
   samme metode. Vurder én delt port for mindre duplisering (endrer eksisterende konstruktør-/
   testkontrakter, derfor ikke gjort i en audit-PR).
3. **Integrasjonstest av migrasjonene.** ✅ Adressert i Fase 9B-1: `migrations`-jobben i CI kjører
   alle migrasjonene mot en ephemeral Postgres og verifiserer skjema/RLS/EXECUTE-policy (harness i
   `supabase/test/`). Fanger skjema-drift, SQL-feil, manglende roller/extensions og feil rekkefølge.
4. **FK-indeks for `agent_steps`/`agent_outputs` i doc-ens indeksliste** kunne presiseres
   (`(provenance_run_id, position)`), men dekkes i dag av «m.fl.».

## Konklusjon

Persistenslaget er konsistent og trygt: lik repository-kontrakt, fullstendige read-id-guards,
korrekt server-only EXECUTE-policy, atomiske RPC-er og kjørbare migrasjoner i riktig rekkefølge.
De eneste reelle avvikene var utdaterte SQL-blokker i skjemadokumentet (rettet). De gjenstående
funnene er konsistens-/verktøyforbedringer uten korrekthetskonsekvens, lagt i TODO.
