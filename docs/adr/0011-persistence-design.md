# ADR 0011: Persistensdesign (Postgres/Supabase) før tilkobling

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

Domenekontraktene er nå modne (provenance, kilderegister, ID-strategi, enheter). Før vi
kobler til en database vil vi fastsette **hvordan** domenet mappes til Postgres/Supabase,
slik at Fase 8B (faktisk tilkobling) blir mekanisk og trygg. Vi kobler **ikke** til noe i
denne fasen.

## Beslutning

- **Postgres/Supabase** velges som backend: relasjonell integritet, `CHECK`-constraints,
  `jsonb` for innebygde strukturer, og Supabase gir auth/RLS/Storage senere uten egen drift.
- **Zod/domeneskjema forblir kilde til sannhet.** Tabellene (se
  `docs/architecture/database-schema.md`) speiler domenet. Repository-laget validerer
  `unknown` mot Zod før innskriving; databasen er sekundær håndhevelse.
- **Repository-laget er eneste vei inn.** Ingen direkte `insert`/`update` utenom
  `packages/repository`. En fremtidig `SupabaseRepository` følger samme `Repository<T>`-kontrakt
  som `InMemoryRepository`.
- **`ProductionId`/`Uuid` håndheves i persistenslaget.** Primærnøkler er `uuid`. `idMeetsPolicy`
  + `DEFAULT_PRODUCTION_POLICY` avviser ikke-UUID i produksjonskontekst.
- **Fixture-ID-er holdes utenfor produksjonslagring.** Lesbare id-er er kun for seed/test
  (`FIXTURE_POLICY`); de skal aldri skrives til produksjonstabeller.
- **`sourceRecordId` valideres mot approved kilde.** Før en entitet/bevis lagres, sjekker
  repository-laget (`ReferenceValidationPolicy`) at referert `SourceRecord` finnes og har
  `approval_status = 'approved'`.
- **`provenanceRunId` kobles til entiteter.** Når en entitet produseres av en kjøring, lagres
  koblingen (og valideres at kjøringen finnes). Polymorfe `subject_type/subject_id`-referanser
  håndheves i repository-laget framfor harde FK-er.

### Typer innført nå (ingen Supabase-avhengighet)

`ProductionRepositoryPolicy`, `ReferenceValidationPolicy`, `RepositoryContext`,
`ProductionRepositoryOptions` og hjelperen `idMeetsPolicy` (ren funksjon). Disse beskriver
kontrakten 8B skal implementere.

## Konsekvenser

- Fase 8B kan implementere `SupabaseRepository` mot en kjent kontrakt og et kjent skjema.
- Validering finnes to steder (Zod i repo + `CHECK` i DB); Zod er autoritativ, DB er
  sikkerhetsnett.
- Noen invarianter spenner over tabeller (f.eks. "publisert ingrediens krever bevis") og
  håndheves i repository-laget, ikke som `CHECK`.

## Alternativer vurdert

- **ORM med egne modeller som sannhet:** forkastet – ville konkurrere med Zod-domenet.
- **Native Postgres-enums:** forkastet i v1 – `text` + `CHECK` speiler Zod og er lettere å
  utvide. Kan revurderes.
- **Skrive direkte mot Supabase fra appene:** forkastet – bryter med "valider før lagring".
