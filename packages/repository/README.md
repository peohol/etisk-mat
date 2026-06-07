# @etisk-mat/repository

Lagringsuavhengig repository-lag.

## Hvorfor

Et ikke-forhandlelig prinsipp er at **all data valideres mot domeneskjema før
lagring**. Dette laget håndhever det teknisk: `save` og `upsert` tar `unknown` og
kjører domeneskjemaet (Zod) via `@etisk-mat/validation` før noe lagres.

## Hva v1 inneholder

- `Repository<T>` – generisk, lagringsuavhengig grensesnitt.
- `InMemoryRepository` – implementasjon for test og lokal utvikling.
- Feilklasser: `RepositoryError`, `RepositoryValidationError`, `EntityNotFoundError`,
  `DuplicateEntityError`.
- Policy-/kontrakt-typer for produksjonslagring (ingen Supabase-avhengighet):
  `ProductionRepositoryPolicy`, `ReferenceValidationPolicy`, `RepositoryContext`,
  `ProductionRepositoryOptions`, og hjelperen `idMeetsPolicy`.

## Bruk

```ts
import { InMemoryRepository } from "@etisk-mat/repository";
import { Recipe } from "@etisk-mat/domain";

const recipes = new InMemoryRepository(Recipe, { name: "Recipe" });
await recipes.save(ukjentData); // validerer mot Recipe-skjemaet før lagring
```

## Planlagt: SupabaseRepository (Fase 8B)

En kommende `SupabaseRepository` skal følge samme `Repository<T>`-kontrakt som
`InMemoryRepository`, og i tillegg:

1. **Validere `unknown` mot Zod** før enhver skriving (som i dag).
2. **Kreve UUID for produksjonslagring** (`idMeetsPolicy` + `DEFAULT_PRODUCTION_POLICY`);
   lesbare fixture-ID-er avvises i produksjonskontekst.
3. **Sjekke referanser før lagring** (`ReferenceValidationPolicy`): `sourceRecordId` finnes
   og er `approved`, `provenanceRunId` finnes.
4. **Returnere validerte domenetyper** (aldri rå databaserader).
5. **Være eneste vei inn** – ingen direkte databasebruk utenom repository-laget.

Skjemaforslaget ligger i `docs/architecture/database-schema.md`. Ingen Supabase-klient,
tilkobling eller env-verdier innføres før Fase 8B.

## Bevisst ikke i v1

Ingen Supabase/Postgres-tilkobling, ingen migrations, ingen auth, ingen Inngest og ingen
eksterne API-kall. Database-backet implementasjon følger samme `Repository`-kontrakt
(se `docs/adr/0005-repository-layer.md` og `docs/adr/0011-persistence-design.md`).
