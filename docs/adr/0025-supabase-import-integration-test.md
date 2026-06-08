# ADR 0025: Integrasjonstest av Matvaretabellen-testimporten mot ephemeral Postgres

- Status: Akseptert
- Dato: 2026-06-08

## Kontekst

`persistMatvaretabellenImport` (ADR 0023/0024) var verifisert in-memory, men ikke mot et ekte
Postgres-skjema. Vi ville bekrefte at den kontrollerte testimporten (5 ingredienser, 45 `EvidenceItem`,
45 `AttributeProvenance`, 1 `ProvenanceRun`) faktisk kan skrives gjennom de **eksisterende
Supabase-repositoryene** mot en ephemeral Postgres – **uten** live Supabase, secrets eller API-kall.

Tre forhold formet løsningen:

1. **Transport.** Supabase-stores (`createSupabase*Store`) snakker HTTP mot PostgREST, ikke direkte mot
   Postgres. Migrasjons-CI bruker en ren `postgres:16`-service-container (ingen PostgREST/GoTrue/JWT).
2. **RLS/roller.** Migrasjonene aktiverer RLS uten policyer; `prepare.sql` lager `service_role` som
   `nologin noinherit` (uten `BYPASSRLS`). PostgREST ville krevd JWT-secret, en `authenticator`-rolle,
   `BYPASSRLS`/policyer og schema-cache-reload – mye infrastruktur og flere flake-kilder.
3. **ID-er.** Produksjonsskjemaet bruker `uuid`-kolonner (RPC-ene caster `(...->>'id')::uuid`).
   Testimporten har lesbare fixture-id-er (`ing-mvt-…`, `src-matvaretabellen`, `run-mvt-test-import`).

## Beslutning

**Kjør de EKTE repository-klassene mot ephemeral Postgres via tynne `pg`-backede store-adaptere, koblet
til som `postgres`-superbruker.**

- **`pg`-stores som speiler Supabase-stores** (`packages/repository/src/testing/pgStores.ts`): atomisk
  skriving går via de SAMME Postgres-RPC-funksjonene migrasjonene definerer
  (`insert/upsert_ingredient_with_evidence`, `*_attribute_provenance`, `*_provenance_run`); enkle
  tabeller skrives/leses direkte. De injiseres i de EKTE `Supabase*Repository`-klassene
  (`createPgRepositories`), så validering/policy/referansesjekk/rad-mapping + RPC-SQL + skjema/constraints
  testes. Kun den tynne HTTP-adapteren testes ikke (den er allerede fake-enhetstestet).
- **Superbruker = service-role-oppførsel.** `postgres` omgår RLS og EXECUTE-grants på samme måte som
  `service_role` (med `BYPASSRLS`) gjør server-side i ekte Supabase. Vi slipper PostgREST/JWT.
- **Deterministisk fixture-id → UUIDv5** (`createFixtureIdToUuidMapper`, RFC 4122 v5, fast namespace):
  remapper ALLE id-er + referanser konsistent før skriving. Stabil på tvers av kjøringer (kreves for
  idempotens). Repositoryene kjører med standard produksjonspolicy (UUID kreves).
- **Rekkefølge (Supabase-repoenes referansekrav):** seed `SourceRecord` → seed `source_snapshots`
  (EvidenceItem-repoet validerer mot LAGRET snapshot, ikke embedded `source`) → persist
  (`ProvenanceRun` → `EvidenceItem` → `Ingredient` → `AttributeProvenance`). En liten seed-funksjon
  `seedMatvaretabellenTestImport(repositories, { mapId })` kapsler dette (ingen nettverkskall selv).
- **Testen kjører selv migrasjonene** (`prepare.sql` + alle `migrations/*.sql`, idempotent) mot
  ephemeral Postgres, seeder, importerer, leser tilbake, og verifiserer radtall, status (`needs_review`,
  aldri `published`, `isExampleData: false`), `provenanceRunId`-kobling, kilde (`src-matvaretabellen`),
  `source_import`/`succeeded` og deterministisk `outputHash`. Idempotens (to kjøringer → `updated`, ikke
  duplikat) og en negativ test (manglende `SourceRecord` → stopp før skriving, ingen delvis skriving).
- **Egen CI-jobb `supabase-import`** (samme `postgres:16`-service som migrasjonsjobben + Node/pnpm).
  Testen er gated på `DATABASE_URL`, så `pnpm test` (uten DB) hopper den over – vanlige enhetstester
  forblir raske og stabile. En in-memory enhetstest av seed-/remapping-logikken kjører i `test`-jobben.

## Konsekvenser

- Ny dev-avhengighet `pg`/`@types/pg` (kun testinfrastruktur i `src/testing/`; ikke eksportert fra
  pakkens index, ikke en produksjonsklient). Web/worker påvirkes ikke.
- Verifiserer repository-laget + RPC + skjema mot ekte Postgres, men IKKE PostgREST-adapterne (bevisst –
  de er fake-enhetstestet; å kjøre PostgREST ville vært dyrt/flaky).
- **Live Supabase er fortsatt ikke koblet til.** Fortsatt bare 5 testingredienser, ingenting publiseres,
  ingen scoringendring, ingen Inngest. `outputHash` er identiteten til HVA som ble importert (kanoniske
  fixture-id-er), uavhengig av lagrings-UUID-ene.
- Neste steg er ett av: (a) kontrollert live Supabase-seed i et dev-prosjekt, (b) Inngest-workflow for
  importen, eller (c) brukerrettet UI-shell når Claude Design er ferdig.
