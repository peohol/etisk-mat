# ADR 0004: Pipeline-provenance (agent-/prosess-sporbarhet)

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

Plattformen sporer allerede KILDEN til data via `SourceMetadata` og `EvidenceItem`.
Men data produseres og transformeres i stor grad av KI-agenter, og vi mangler sporbarhet
for HVILKEN agent/prosess som produserte, tolket eller transformerte data. For en
auditerbar og reproduserbar plattform trenger vi å kunne svare på: hvilken kjøring,
hvilken prompt-versjon, hvilken modell, hvilke inn-/utdata, og med hvilket resultat.

## Beslutning

Legg til rene datakontrakter (Zod-modeller) i `packages/domain` for pipeline-provenance,
uten database, uten Inngest og uten modell-API:

- `ProvenanceRun` – én kjøring: `runType`, `status`, `createdBy` (human/agent/system),
  `startedAt`/`completedAt`, `promptVersion`, `modelRef`, `inputHash`/`outputHash`,
  `sourceIds`, `evidenceIds`, `confidence`, `errors`/`warnings`, `steps`, `outputs`.
- `AgentStep` – delsteg (source_review, extraction, translation, unit_conversion,
  validation, scoring, critique).
- `AgentOutput` – `schemaName`, `schemaVersion`, `validated`, `validationErrors`,
  `outputHash`, `storedEntityIds`.
- `PromptVersionRef`, `ModelRef`, `InputSnapshotRef` – referanser (pekere), ikke innhold.

### Håndhevede invarianter

- En `succeeded` `ProvenanceRun` må ha `outputHash`.
- `AgentOutput` kan ikke markeres som lagret (`storedEntityIds`) uten å være `validated`.

### ModelRef og sikkerhet

`ModelRef` er kun metadata (provider/name/version). Ingen modell-API kalles, og ingen
konkret modellidentitet hardkodes i kildekoden.

## Konsekvenser

- Full sporbarhet blir mulig ende-til-ende: `formulaVersion` + `dataVersion` +
  `inputHash`/`outputHash` + `promptVersion` + `modelRef`.
- Modellene står foreløpig frittstående. Å knytte `provenanceRunId` inn i
  `Recipe`/`Ingredient`/`Score`, samt faktisk lagring/orkestrering, er senere faser.

## Alternativer vurdert

- **Felter spredt på hver entitet:** forkastet – provenance er tverrgående og passer
  bedre som en egen kjørings-post.
- **Vente til database finnes:** forkastet – repoet er kontrakt-først, så datamodellen
  defineres før persistens.
