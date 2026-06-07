# ADR 0016: Persistens for pipeline-provenance (8B-2C-ii-a)

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

`ProvenanceRun` er et dypt aggregat: en kjøring med ordnede `steps` (hvert steg kan ha én
`output`), run-nivå `outputs`, samt referanser til kilder og bevis. Bygger på ADR 0013–0015.

## Beslutninger

- **Migrasjon:** `provenance_runs`, `agent_steps`, `agent_outputs`, og join-tabellene
  `provenance_run_sources` og `provenance_run_evidence`. Alle RLS server-only.
- **Referanser via join-tabeller:** `sourceIds`/`evidenceIds` lagres i join-tabeller med FK til
  `source_snapshots` / `evidence_items` (ikke `uuid[]`), for referanseintegritet.
- **`storedEntityIds` som `uuid[]`:** disse er **polymorfe** referanser (kan peke på ulike
  entitetstyper), så de lagres som `uuid[]` UTEN FK (jf. polymorfe `subject_id`). UUID-policy
  håndheves i repository-laget.
- **`agent_outputs`:** surrogat-`id` (`gen_random_uuid()`) siden domenets `AgentOutput` ikke har
  egen id. Run-nivå outputs har `agent_step_id = null`; steg-output har `agent_step_id` satt.
  `position` bevarer rekkefølge. `agent_steps` bruker domenets `id` som PK, med `position` for orden.
- **jsonb:** `promptVersion`, `modelRef`, `inputSnapshot` (og stegets `input`) lagres som jsonb
  (domeneobjektene som de er).
- **Atomisk RPC:** `insert_provenance_run` / `upsert_provenance_run` (med hjelpere) skriver hele
  aggregatet i én transaksjon. `SECURITY INVOKER`; `EXECUTE` trukket fra `PUBLIC`, gitt til
  `service_role` (server-only).
- **Validering/policy:** Zod-invariantene (succeeded ⇒ outputHash; output lagret ⇒ validated)
  håndheves før DB. UUID-policy på `run.id`, hver `step.id`, alle `sourceIds`/`evidenceIds` og alle
  `storedEntityIds`. Read-id-guard som i øvrige repositoryer.

## Konsekvenser

- Kjøringer kan lagres/leses som ett aggregat med bevart steg-rekkefølge.
- `storedEntityIds` har ikke FK-integritet (polymorf) – bevisst, dokumentert.
- Lesing reassemblerer aggregatet fra flere tabeller (flere spørringer per kjøring; akseptabelt i v1).

## Avgrensning

Ingen `scores`, ingen `attribute_provenance`, og `provenanceRunId` knyttes IKKE inn i andre
entiteter i denne fasen.

## Alternativer vurdert

- **steps/outputs som jsonb på `provenance_runs`:** forkastet – normalisering til egne tabeller
  var et krav (sporbarhet/spørrbarhet).
- **`storedEntityIds` som join-tabell med FK:** forkastet – polymorfe referanser har ingen enkelt
  FK-måltabell.
