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

## Bruk

```ts
import { InMemoryRepository } from "@etisk-mat/repository";
import { Recipe } from "@etisk-mat/domain";

const recipes = new InMemoryRepository(Recipe, { name: "Recipe" });
await recipes.save(ukjentData); // validerer mot Recipe-skjemaet før lagring
```

## Bevisst ikke i v1

Ingen Supabase/Postgres-tilkobling, ingen migrations, ingen auth, ingen Inngest og
ingen eksterne API-kall. En database-backet implementasjon skal følge samme
`Repository`-kontrakt (se `docs/adr/0005-repository-layer.md`).
