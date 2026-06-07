# ADR 0018: Persistens for attribute_provenance (8B-2C-ii-c)

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

`AttributeProvenance` (ADR 0007) knytter ETT enkeltattributt på en entitet (f.eks.
`densityGramPerMl`, `gramPerPiece`, en næringsverdi eller prisdata) til bevis/kilder,
confidence og eventuelt kjøringen som fastsatte verdien. Vi vil persistere dette som et
eget lag, slik at enkeltattributter senere kan spores til kilder, bevis og pipeline-kjøringer.

To ting skiller modellen fra `Score` (ADR 0017): domenets `AttributeProvenance` har allerede
en egen `id` (ingen innpakning trengs), og den har to relasjoner – `evidenceIds` og `sourceIds`
– i tillegg til en valgfri `provenanceRunId`.

Persistensforslaget i Fase 8A (`docs/architecture/database-schema.md`) skisserte `evidence_ids`
og `source_ids` som inline `uuid[]`-kolonner med en `CHECK (cardinality(...) >= 1 ...)`. Denne
fasen normaliserer dem til koblingstabeller i stedet.

## Beslutninger

- **Migrasjon `attribute_provenance` + koblingstabeller:** `uuid` PK; polymorf `subject_id`
  (`ingredient`/`recipe`) UTEN hard FK i denne fasen; `attribute`/`value`/`value_unit` speiler
  domenet; `confidence` med `CHECK (between 0 and 1)`; `provenance_run_id` valgfri FK →
  `provenance_runs`; `created_at`/`notes`. `evidenceIds`/`sourceIds` normaliseres til
  `attribute_provenance_evidence` (FK → `evidence_items`) og `attribute_provenance_sources`
  (FK → `source_snapshots`), begge med `ON DELETE CASCADE` og komposittnøkkel. RLS aktivert
  uten policyer (kun service-role).
- **Join-tabeller fremfor inline arrays:** gir ekte FK-integritet mot `evidence_items` /
  `source_snapshots` og er konsistent med ingrediens-/provenance-mønstrene. Zod-refinen
  («minst ett bevis eller én kilde») håndheves i repository-laget før DB – ikke som CHECK,
  siden barna settes inn separat fra forelder-raden.
- **Ingen `*Record`-innpakning:** i motsetning til `Score` har `AttributeProvenance` egen `id`,
  så repository-laget jobber direkte på domenetypen.
- **Atomisk skriving via RPC:** `insert_attribute_provenance` / `upsert_attribute_provenance`
  (SECURITY INVOKER) skriver rad + koblinger i én transaksjon; `evidence_ids`/`source_ids`
  dedupliseres i SQL (`select distinct ... from unnest`). `EXECUTE` er trukket fra `public` og
  gitt eksplisitt til `service_role`.
- **`SupabaseAttributeProvenanceRepository`:** `save`/`upsert` tar `unknown`, validerer mot Zod
  (inkl. refinen), håndhever UUID-policy på `id`, `subjectId`, hver `evidenceId`, hver `sourceId`
  og (hvis satt) `provenanceRunId` FØR DB, og sjekker via en smal `AttributeReferenceChecker`
  (`evidenceExists`/`sourceSnapshotExists`/`provenanceRunExists`) at hver referanse finnes.
  Returnerer domenetype. Read-id-guard; `clear()` ikke støttet.
- **Egen referansesjekk-port:** `AttributeReferenceChecker` er en ny, dedikert port (ikke en
  utvidelse av eksisterende `ReferenceChecker`), slik at eksisterende fakes/tester ikke brytes.
- **`subjectId`:** ikke FK-validert i denne fasen (polymorf) – kun UUID-format.

## Konsekvenser

- Attributt-nivå provenance kan lagres/leses og knyttes til bevis, kilder og kjøringer, med
  FK-integritet og atomisk lagring.
- `created_at` er DB-styrt på koblingsnivå, men selve `created_at` på forelder speiler domenet.
- Skjemadokumentet oppdateres til join-tabell-varianten (avviker fra 8A-skissen).

## Avgrensninger

- **Ikke** koblet `provenanceRunId` inn i `Recipe`/`Ingredient`/`EvidenceItem` (egen, senere
  oppgave – krever domeneendring og er bevisst utenfor denne PR-en).
- Ingen reelle data, ingen reelle skåringsformler, ingen auth, ingen Inngest, ingen crawling.
  Ingen service-role i klientkode.

## Alternativer vurdert

- **Inline `uuid[]`-kolonner med CHECK (8A-skissen):** forkastet – mister FK-integritet mot
  bevis/kilder og er inkonsistent med øvrige normaliserte relasjoner.
- **Utvide eksisterende `ReferenceChecker`:** forkastet – ville brutt eksisterende fakes; en
  egen, smal port er enklere å teste isolert.
- **Håndheve «minst ett bevis/kilde» som DB-CHECK:** ikke mulig på en ren join-modell ved
  innsetting av forelder-raden; håndheves i repository-laget (Zod-refine) i stedet.
