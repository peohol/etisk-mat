# ADR 0017: Score-persistens og midlertidig ScoreRecord

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

Vi vil persistere `Score` som eget lag. To utfordringer: domenets `Score` har ingen `id`, og
en skår kan være produsert av en `ProvenanceRun` (kobling som ikke hører til selve
domeneskåren). Vi vil unngå en bred domenemodellendring før scoreversjonering er bestemt.

## Beslutninger

- **Migrasjon `scores`:** én tabell (ingen barn → ingen RPC). `uuid` PK; polymorf `subject_id`
  (ingrediens/oppskrift) UTEN hard FK i denne fasen; `provenance_run_id` valgfri FK →
  `provenance_runs`; `explanation` som `jsonb`; `CHECK` på `value` (0–100) og `confidence`
  (0–1); RLS server-only.
- **`ScoreRecord` i repository-laget:** `{ id, score, provenanceRunId? }`. Vi **utvider ikke**
  domenets `Score` med `id` nå – id og provenance-kobling hører til lagringen, og vi venter med
  domeneendring til scoreversjonering er avklart.
- **Mapping:** `toScoreRow`/`fromScoreRow`. `explanation` lagres som `jsonb` og valideres tilbake
  mot `ScoreExplanation` via `Score.parse`.
- **`SupabaseScoreRepository`:** `save`/`upsert` tar `unknown`, validerer mot `ScoreRecord`
  (Score-invariantene value/confidence via Zod), håndhever UUID-policy på `id`,
  `score.subjectId` og (hvis satt) `provenanceRunId` før DB, og sjekker at `provenanceRunId`
  finnes via en liten `ScoreReferenceChecker` (`provenanceRunExists`). Returnerer `ScoreRecord`.
  Read-id-guard; `clear()` ikke støttet.
- **`subjectId`:** ikke FK-validert i denne fasen (polymorf) – kun UUID-format.

## Konsekvenser

- Domenets `Score` forblir uendret; skårer kan lagres/leses og knyttes til kjøringer.
- `created_at` på tabellen er DB-styrt og ikke en del av `ScoreRecord`.
- Når scoreversjonering designes, kan `id` ev. flyttes inn i domenet og `ScoreRecord` avvikles.

## Alternativer vurdert

- **Legge valgfri `id` på domenets `Score` nå:** utsatt – bred endring før versjoneringsmodellen
  er bestemt.
- **Polymorf FK på `subject_id`:** forkastet – ingen enkelt måltabell; håndteres som `subject_id`
  ellers (UUID-format i repo).
