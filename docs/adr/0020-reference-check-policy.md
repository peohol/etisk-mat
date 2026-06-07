# ADR 0020: Harmonisert referanse-eksistenssjekk i repository-laget (9B-2B)

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

Persistens-auditen (Fase 9A, `docs/architecture/persistence-audit.md`) fant at repositoryene var
inkonsistente i hvordan de håndterte referanser: `EvidenceItem`, `Score` og `AttributeProvenance`
pre-sjekket at refererte rader fantes (med pene, deterministiske feil), mens `Ingredient`,
`Recipe` og `ProvenanceRun` stolte utelukkende på database-FK-er (atomisk via RPC). Begge er
trygge, men kontrakten og feilmeldingene var ulike. Vi vil ha én tydelig, harmonisert policy.

## Beslutning

**Referansepolicy.** Repository-laget pre-sjekker en referanse når minst én gjelder:

1. referansen uttrykkes eksplisitt i domenemodellen, eller
2. referansen er nødvendig for en meningsfull, brukbar feilmelding, eller
3. referansen kan ikke uttrykkes som en enkel hard FK (f.eks. polymorf `subjectId`).

**DB-FK er fortsatt det autoritative sikkerhetsnettet.** Repository-pre-sjekken er for kontrakt,
deterministiske feil og bedre feilmeldinger – ikke en erstatning for databaseintegritet. (For
polymorfe referanser, som ikke har FK, er repository/format-sjekken den eneste håndhevingen i v1;
eksistens FK-valideres ikke fordi det ikke finnes én måltabell.)

**Rekkefølge i `save`/`upsert`:** `validate (Zod) → UUID-policy → referanse-pre-sjekk → DB`.

**Smale porter (interface segregation).** Vi innfører enkeltansvarlige referansesjekk-porter i
`referenceChecker.ts` og gjenbruker den delte `ProvenanceRunReferenceChecker` (ADR/Fase 9B-2A):
`SourceRecordReferenceChecker`, `SourceSnapshotReferenceChecker`, `EvidenceReferenceChecker`,
`IngredientReferenceChecker`, `ProvenanceRunReferenceChecker`. Hvert repository tar inn akkurat
de(n) porten(e) det trenger. Bevisst IKKE ett stort generisk referansesystem.

**Hva som nå pre-sjekkes (eksistens) per repository:**

| Repository | Pre-sjekkede referanser | Polymorf (kun format) |
|---|---|---|
| SourceRecord | – | – |
| SourceSnapshot | `sourceRecordId` (eksistens) | – |
| EvidenceItem | snapshot finnes + `approved`, `provenanceRunId` | `subjectId` |
| Ingredient | hver `evidenceId`, `provenanceRunId` | – |
| IngredientAlias | `source` (snapshot finnes) | – |
| Recipe | snapshot finnes + `approved`, hver `ingredientId`, `provenanceRunId` | – |
| Score | `provenanceRunId` | `subjectId` |
| ProvenanceRun | hver `sourceId` (snapshot), hver `evidenceId` | `storedEntityIds` |
| AttributeProvenance | hver `evidenceId`, hver `sourceId`, `provenanceRunId` | `subjectId` |

`approved` = `sourceRecordIsApproved` håndheves mot det LAGREDE snapshotet (jf. ADR 0013), ikke det
innebygde source-objektet. `SourceSnapshot` sjekker kun at kilderegister-posten FINNES (ikke
approval) – approval hører til EvidenceItem-/Recipe-flyten.

## Konsekvenser

- Enhetlig kontrakt: alle eksplisitte, FK-bare referanser gir nå en deterministisk
  `RepositoryError` FØR DB-kallet, med en lesbar melding, i stedet for en innpakket FK-feil.
- DB-FK-ene og de atomiske RPC-ene er uendret og fanger fortsatt alt (inkl. kappløp mellom
  pre-sjekk og skriving). Pre-sjekken er «beste innsats før DB», ikke en garanti.
- Ingen endring i domenemodeller, migrasjoner, RPC eller lagringsformat.

## Avgrensninger

- Ingen FK fjernet; ingen nye tabeller/migrasjoner.
- Polymorfe referanser (`subjectId`, `storedEntityIds`) eksistens-sjekkes ikke (criterion 3).
- Ingen auth/UI/Inngest/reelle data/crawling/scoringformler.

## Alternativer vurdert

- **Bare stole på DB-FK overalt (fjerne pre-sjekk):** forkastet – gir dårligere, ikke-deterministiske
  feil og bryter med eksisterende kontrakt for EvidenceItem/Score/AttributeProvenance.
- **Ett stort generisk `ReferenceChecker`-grensesnitt:** forkastet – fragmenterer dårligere ved
  testing og kobler repos til metoder de ikke bruker; vi foretrekker små, segregerte porter.
