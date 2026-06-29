# ADR 0131: Redigerbare datalån i databasen + admin-UI (oppfølging av ADR 0130)

- Status: Akseptert
- Dato: 2026-06-29
- Relaterte: ADR 0130 (deklarativt datalån – domene + kuratert kode-register),
  ADR 0124 (ingrediens-substitusjoner – nærmeste analog: DB + RPC + repository + admin-UI + «DB vinner,
  seed som fallback»), ADR 0062 (`ingredient_review_decisions` – tekst-id uten hard FK).
  CLAUDE.md-prinsipp 1 (provenance/sporbarhet) + 3 (Zod-validering) + 9 (deterministiske tall).

## Kontekst

ADR 0130 gjorde datalån (næring + tetthet) deklarative, men koblingene bor i et KURATERT KODE-register
(`INGREDIENT_DATA_BORROWS` i `packages/matvaretabellen`). Å legge til, endre eller fjerne et lån krever
da en kodeendring + PR. Repo-eier (lege, ikke utvikler) skal kunne forvalte lånene uten kode, slik det
allerede er gjort for ingrediens-substitusjoner (ADR 0124) og live-vurderinger: redigerbart, lagret i
databasen, skalerbart.

## Beslutning

Speil substitusjons-arkitekturen. Innfør en DB-tabell `ingredient_data_borrows` + atomiske RPC-er +
`SupabaseIngredientDataBorrowRepository` + admin-UI (`/admin/data-borrow`) med korpus-søk på vanlig navn.
Web og worker leser DB-lånene og foretrekker dem over kode-seedet («DB vinner, fall tilbake til seed»),
med `expandIngredientDataBorrows` (ADR 0130) som felles, uendret kjerne.

### Datamodell

`ingredient_data_borrows` har ÉN rad per LÅNTAKER (`ingredient_id` primærnøkkel):

- `ingredient_id text primary key` – låntakeren. **`text`, ikke `uuid`**, og **ingen FK til
  `ingredients`**: låntaker kan være et pipeline-utkast med lesbar id (f.eks. `ing-limesaft`) som ikke har
  en korpus-rad. Samme mønster som `ingredient_review_decisions.ingredient_id` (ADR 0062).
- `nutrition_from_id text`, `density_from_id text` – utlånere (nullable; minst én kreves).
- `rationale text not null`, `created_at`, `updated_at`.
- CHECK `at_least_one_lender` (minst én utlåner) og `no_self_borrow` (ingen selv-lån) – speiler domenets
  `superRefine`. RLS aktivert UTEN policyer (server-only via `service_role`).

RPC-er (`security invoker`, EXECUTE kun til `service_role`): `upsert_ingredient_data_borrow(jsonb)`
(atomisk enkeltrad-upsert på `ingredient_id`) og `delete_ingredient_data_borrow(text)`.

### Sporbarhet (prinsipp 1 + 9)

Utlåneren MÅ være en ekte korpus-ingrediens – håndheves **app-side** i repository-laget (ikke som DB-FK,
siden korpuset ikke er en Supabase-tabell), akkurat som kode-registeret gjør i dag. Et lån mot en ukjent
utlåner avvises før lagring, så «lånt fra X»-lenken alltid peker på en gyldig ingrediensside. Lånte tall
er fortsatt deterministiske (utlånerens kildebelagte data, ingen LLM), bærer utlånerens kilde og er merket
«lånt» med lavere confidence. Kun næring + tetthet – aldri miljø/dyrevelferd.

## Slices

- **Slice 1 (denne):** migrasjon `ingredient_data_borrows` + upsert/delete-RPC + `verify.sql`-sjekker.
  Kjøres mot DEV via GitHub Actions. Additivt – ingen leser tabellen ennå.
- **Slice 2:** `SupabaseIngredientDataBorrowRepository` (Zod-validering, korpus-håndheving, ingen selv-lån)
  + row/store-mapping + tester.
- **Slice 3:** admin-UI `/admin/data-borrow` + AdminNav-lenke; korpus-søk for låntaker + utlåner, velg
  næring/tetthet, fritekst-begrunnelse; server-actions. Jargongfritt (ingen rå `ing-…`-ider i UI).
- **Slice 4:** web (`ingredient-data-borrow.ts`) + worker (`runScoreStep`) union-er/foretrekker DB-lån over
  kode-seedet; `expandIngredientDataBorrows` beholdes som felles kjerne. Tester for at et DB-lån gir lånt
  næring/tetthet i visning + skåring.
