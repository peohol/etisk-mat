# ADR 0005: Repository-lag som håndhever validering før lagring

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

Et ikke-forhandlelig prinsipp er at all data skal valideres mot domeneskjema før
lagring. Hittil har dette vært en frittstående hjelpefunksjon (`@etisk-mat/validation`)
som ingenting *tvang* konsumentene til å bruke. Vi vil ha en persistensgrense som
håndhever validering teknisk, og som senere kan implementeres mot Supabase/Postgres –
uten å koble til noe nå.

## Beslutning

Innfør `packages/repository`:

- `Repository<T>` – et generisk, lagringsuavhengig grensesnitt.
- `save(input: unknown)` og `upsert(input: unknown)` validerer input mot et Zod-skjema
  (via `@etisk-mat/validation`) FØR lagring. Ugyldige data lagres aldri.
- `InMemoryRepository` – implementasjon for test og lokal utvikling.
- Repository-spesifikke feilklasser: `RepositoryError`, `RepositoryValidationError`,
  `EntityNotFoundError`, `DuplicateEntityError`.

Fordi validering kjører hele domeneskjemaet, håndheves også domeneinvariantene
automatisk – f.eks. at eksempeldata ikke kan lagres som `published`, og at en
`succeeded` `ProvenanceRun` må ha `outputHash`.

### Bevisst utenfor scope

Ingen Supabase/Postgres-tilkobling, ingen database-migrations, ingen auth, ingen
Inngest og ingen eksterne API-kall. En database-backet implementasjon skal følge
nøyaktig samme `Repository`-kontrakt.

## Konsekvenser

- Validering håndheves ved persistensgrensen, ikke som en frivillig konvensjon.
- Konsumenter kan skrive mot `Repository<T>` og bytte implementasjon senere uten endring.
- Neste steg: en Supabase/Postgres-implementasjon, og å knytte `provenanceRunId` inn i
  entiteter når data faktisk lagres.

## Alternativer vurdert

- **La kallere validere selv:** forkastet – lett å omgå, prinsippet blir uforpliktende.
- **Vente til database finnes:** forkastet – repoet er kontrakt-først; grensen defineres
  før persistens.
