# ADR 0003: Provenance- og skåringsfelter i datamodellen

- Status: Akseptert
- Dato: 2026-06-06

## Kontekst

En kritisk gjennomgang av første versjon avdekket at datamodellen manglet felter
som trengs for sporbarhet og reproduserbarhet:

- `Score` manglet referanse til hva den gjelder (subjekt) og hvilket grunnlag (basis).
- `EvidenceItem` var ikke koblet til et subjekt, og tallverdier manglet målegrunnlag.
- `SourceMetadata` manglet pålitelighet, innhentingsmetode og snapshot.
- `formulaVersion` var duplisert på både `Score` og `ScoreExplanation`.

## Beslutning

- `Score`: legg til `subjectType` + `subjectId`, `basis` (per_serving/per_100g/total/unspecified)
  og valgfri `dataVersion` (snapshot/versjon av underliggende data). `formulaVersion`
  beholdes kun på `Score`.
- `EvidenceItem`: legg til valgfri `subjectType` + `subjectId`, og `valueBasis`
  (per_100g/per_kg/per_serving/per_item/absolute).
- `SourceMetadata`: legg til `reliabilityTier`, `retrievalMethod`, `snapshotHash` og
  `sourceVersion`.

### Bevisst utsatt

- **Normalisering av kilder:** `SourceMetadata` ligger fortsatt innebygd i `EvidenceItem`
  (og `Recipe`). Et eget kilde-register med `sourceId`-referanse vurderes i en senere ADR
  når persistens innføres.
- **Kontrollert enhetsvokabular:** `valueUnit` er fortsatt fritekst. `valueBasis` dekker
  det viktigste for å kunne kombinere verdier; full enhets-enum tas når reelle data kommer.

## Konsekvenser

- Skårer og bevis kan nå lagres og spores selvstendig.
- Confidence kan utledes fra `reliabilityTier` (se confidence-rubrikken).
- Reproduserbarhet styrkes via `formulaVersion` + `dataVersion`/`snapshotHash`.
- Innebygd kilde gir fortsatt duplisering til normalisering innføres.
