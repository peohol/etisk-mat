# ADR 0013: Persistens for source_snapshots og evidence_items (8B-2A)

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

Neste minste persistenslag etter `source_records` er konkrete kilde-snapshots og
bevispunkter. Bygger på ADR 0011 (persistensdesign) og 0012 (første Supabase-integrasjon).
En sentral utfordring: `EvidenceItem` har et **innebygd** `source` (SourceMetadata) i
domenet, mens databasen normaliserer dette til `source_snapshots` + en
`evidence_items.source_snapshot_id`-FK.

## Beslutninger

- **Migrasjoner:** `source_snapshots` og `evidence_items` (RLS aktivert uten policyer =
  server-only). `evidence_items` har `CHECK (value is null or (value_unit is not null and
  value_basis is not null))` og polymorf `subject_*` uten hard FK i denne fasen.
- **Mapping (normalisering):** `toEvidenceItemRow` lagrer `source_snapshot_id =
  evidence.source.id` og lagrer **ikke** det innebygde source-objektet i bevisraden.
  `fromEvidenceItemRow(row, source)` tar det oppløste snapshotet og gjenoppbygger det
  innebygde source-objektet. Lesing slår derfor opp snapshotet og rekonstruerer kilden.
- **Snapshot må finnes først:** lagring av et `EvidenceItem` oppretter **ikke** snapshotet
  automatisk; det sjekkes at `source.id` allerede finnes (`sourceSnapshotExists`). Flyt:
  lagre snapshot → lagre bevis.
- **Referansesjekk-port:** en smal `ReferenceChecker` (`sourceRecordExists`,
  `sourceRecordIsApproved`, `sourceSnapshotExists`) – ikke et generisk system. Default-impl
  bygges fra rad-portene; testbar med fakes. På `EvidenceItem`-lagring slås det **lagrede**
  snapshotet (`source.id`) opp; det må finnes, og dets persisterte `source_record_id` (hvis
  satt) må være `approved`. Approval valideres mot det lagrede snapshotet, **ikke** mot det
  innebygde source-objektet (som ikke persisteres) – ellers kunne en kaller omgå policyen.
- **Read-id-guard:** de nye repositoryene kortslutter id-er som ikke tilfredsstiller
  policyen før DB-kall (konsistent med PR #9), slik at ikke-UUID aldri treffer `uuid`-kolonner.
- **Refererte id-er policy-sjekkes før DB:** `EvidenceItem.source.id` (source_snapshot_id),
  `EvidenceItem.subjectId` (hvis satt), og `SourceMetadata.sourceRecordId` (hvis satt) må
  tilfredsstille policyen før noen lagring/oppslag – så ikke-UUID aldri når en `uuid`-kolonne.
  Polymorf `subjectId` FK-valideres ikke i denne fasen; kun format/policy.

## Konsekvenser

- Ren separasjon: snapshots og bevis lagres uavhengig, med integritet håndhevet i
  repository-laget (utover DB-FK-er, som ikke dekker approval-status eller polymorfe felt).
- Lesing av bevis gjør et ekstra oppslag for å rekonstruere kilden; `list()` er N+1 i v1
  (akseptabelt – kan optimaliseres senere med join/batch).
- Ingen avvik fra ADR 0011/0012; dette er en konkretisering for to nye tabeller.

## Alternativer vurdert

- **Lagre innebygd source som JSONB i evidence-raden:** forkastet – bryter med normaliseringen
  i ADR 0011 (egen `source_snapshots`-tabell med FK).
- **Auto-opprette snapshot ved bevis-lagring:** forkastet – referansekravet «snapshot må
  finnes» gir tydeligere ansvar og unngår skjulte skrivinger.
