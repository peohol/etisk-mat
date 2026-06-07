# ADR 0007: Attributt-nivå provenance

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

Enkelte faktatall er ikke egenskaper «hele entiteten» deler én kilde for, men
selvstendige fakta som hver trenger sin egen provenance og confidence – f.eks.
`densityGramPerMl`, `gramPerPiece`, næringsverdier eller prisdata. Entitetsnivå-
`evidenceIds` er for grovt til å spore hvor ett enkelt attributt kommer fra.

## Beslutning

Innfør modellen `AttributeProvenance` i `packages/domain`:

- `subjectType` + `subjectId` – hvilken entitet attributtet hører til.
- `attribute` – navn/sti, f.eks. `densityGramPerMl`, `gramPerPiece`,
  `nutrition.energyKcalPer100g`, `price.nokPerKg`.
- `value` + `valueUnit` – fastsatt verdi (valgfri).
- `evidenceIds` og/eller `sourceIds` – minst én av dem kreves.
- `confidence` – påkrevd.
- `provenanceRunId` – valgfri kobling til pipeline-provenance (ADR 0004).

I v1 etableres bare kontrakten. Eksisterende entiteter migreres **ikke** til å
kreve den ennå; modellen tas i bruk gradvis når faktatall får kilder.

## Konsekvenser

- Per-attributt sporbarhet og confidence blir mulig (f.eks. for `gramPerPiece`
  som `stk`-omregning hviler på).
- Gradvis innføring uten å bryte eksisterende data.
- Knytter attributter til både kilder/bevis og kjøringer.

## Alternativer vurdert

- **Provenance-felter per attributt på hver entitet:** forkastet – eksploderer
  antall felter og blir uoversiktlig.
- **Kun entitetsnivå `evidenceIds`:** forkastet – for grovt til å spore enkeltfakta.
