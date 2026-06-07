# ADR 0008: Kilderegister før datainnhenting

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

Før vi henter inn reelle oppskrifter, nærings-, pris-, miljø- eller
dyrevelferdsdata, trenger vi en eksplisitt modell for godkjente kilder. Uten et
register risikerer vi å bruke kilder uten avklart lisens/bruksrett, og vi mangler
et sted andre entiteter kan referere kilder fra på en konsistent måte.

## Beslutning

Innfør `SourceRecord` som et kilderegister i `packages/domain`:

- Felter: `id`, `title`, `sourceType`, `publisher`, `url`, `license`, `sourceVersion`,
  `reliabilityTier`, `approvalStatus`, `allowedUse`, `allowedForDimensions`,
  `retrievalMethodsAllowed`, `updateCadence`, `notes`, `createdAt`, `updatedAt`.
- Kontrollert vokabular: `SourceApprovalStatus` (candidate/approved/restricted/rejected),
  `SourceAllowedUse`, `SourceDimension`, `UpdateCadence`. `sourceType`,
  `reliabilityTier` og `retrievalMethodsAllowed` gjenbruker eksisterende enums.
- `SourceMetadata` får et valgfritt `sourceRecordId`. Bakoverkompatibelt: eksisterende
  data/tester trenger ingen endring. Ny data bør referere registeret, mens
  `SourceMetadata` fortsatt bærer snapshot-spesifikke felter (`retrievedAt`,
  `snapshotHash`, `sourceVersion`).

### Håndhevet invariant

En kilde kan bare være `approved` når den har lisens, en konkret `allowedUse`
(ikke `unknown`) og minst én tillatt dimensjon. Kilder uten dette markeres `candidate`
(eller `restricted`/`rejected`) – aldri «godkjent» implisitt. `allowedUse` defaulter
til `unknown` framfor å avvise oppføringen.

## Konsekvenser

- Datainnhenting kan senere gates på `approvalStatus = approved`.
- Kandidatkilder kan dokumenteres uten å påstå at de er godkjent (se
  `docs/source-policy/initial-source-policy.md`).
- Ingen tilkobling, crawling eller import skjer i denne PR-en.

## Alternativer vurdert

- **Frie kildestrenger per entitet:** forkastet – ingen konsistens, ingen styring av
  lisens/bruksrett.
- **Godkjent som standard:** forkastet – bryter med «provenance før produkt» og
  rettighetsvern.
