# ADR 0066: Admin-grensesnitt for ingrediens-reviewkøen (skrive-path)

- Status: Akseptert
- Dato: 2026-06-13
- Relatert: ADR 0059 (admin-dashbord + skrive-path-spørsmålet), ADR 0062 (Supabase-persistens for
  review-beslutninger), ADR 0056 (kanonisering → create_new-utkast), ADR 0047 (Supabase dev)

## Kontekst

Pipelinens kanoniseringssteg (ADR 0056) lager `create_new`-ingrediensutkast som et menneske må
vurdere. Persistens-vertikalen (ADR 0062) ga oss `IngredientReviewDecision` + Supabase-tabellen
`ingredient_review_decisions`, og det read-only admin-dashbordet (ADR 0059) VISER køen. Det som
manglet var skrive-pathen: at admin faktisk kan godkjenne/sammenslå/avvise i selve appen – uten å
redigere JSON-filer (repo-eiers krav).

## Beslutning

### 1. «Supabase som fasit, filer som innboks»

Utkastene (innboksen) leses fra fil-køen (`data/pipeline/ingredients/`), mens admins beslutninger
(fasit) skrives til Supabase. En ingrediens regnes som «vurdert» når den har en beslutning i
Supabase; resten er «venter på review» (`pendingReviewIngredientIds`, splittet av `splitReviewQueue`).

### 2. Skriving via service_role (uautentisert admin foreløpig)

Admin-køen krever ingen innlogging ennå (repo-eiers eksplisitte valg), og
`ingredient_review_decisions` har RLS uten policyer (server-only). Server-actionsene
(`decideIngredient`/`undoDecision`) skriver derfor gjennom service_role-klienten
(`createSupabaseAdminClient`), som omgår RLS – kun server-side, aldri eksponert til nettleseren.
Mangler Supabase-miljøvariablene, degraderer siden pent (banner «ikke konfigurert»). Id-en settes
server-side (UUID), aldri fra klienten.

> Avgrensning: at admin er uautentisert er en bevisst v1-forenkling. Ruten er `noindex` og ikke lenket
> fra app-UI-et, men hvem som helst med URL-en kan skrive i dev-Supabase. Autentisering må på plass før
> reell drift.

### 3. UI: godkjenn / slå sammen / avvis

Hvert ventende utkast får tre valg i ett skjema (ren server-action, ingen klient-JS):
- **Godkjenn som ny** (`approved_new`).
- **Slå sammen** med en eksisterende kanonisk ingrediens, valgt fra et nedtrekk gruppert (optgroup)
  etter kategori over hele Matvaretabellen-korpuset (`matched_existing` + `matchedIngredientId`).
- **Avvis** (`rejected`).

Beslutningen er én per ingrediens (DB-upsert); «Angre» sletter raden og legger utkastet tilbake i køen.
Tilbakemelding gis via `redirect(?status=…)` + `revalidatePath` (progressive enhancement – fungerer
uten JavaScript).

### 4. Dynamisk side

`/admin/ingredients` er `force-dynamic` (leser beslutninger fra Supabase per forespørsel), i motsetning
til det statiske read-only dashbordet. De rene hjelperne (gruppering, kø-splitt, bygging+validering av
beslutning) ligger i `data/ingredient-review.ts` og er enhetstestet; «use server»-fila er tynn.

## Konsekvenser

- Admin kan nå tømme ingrediens-reviewkøen i appen, uten GitHub/JSON-redigering. Beslutningene styrer
  hva som regnes som vurdert.
- **Avgrensninger / neste:** beslutningene endrer ennå ikke fil-køen eller korpuset (en senere
  «apply»-jobb bør realisere `matched_existing` som en faktisk sammenslåing og `rejected` som fjerning;
  ADR 0056-oppfølging). Admin-auth gjenstår. Rikere match-forslag (fuzzy/navnelikhet, ikke bare
  kategorigruppert nedtrekk) kan komme senere. På Vercel leses fil-innboksen best effort – admin kjører
  pipelinen lokalt (ADR 0053).
- Neste admin-byggeklosser (ADR 0059): oversikt over `needs_review`-oppskrifter og redigering av
  ferdige oppskrifter (ingredienser/utstyr/steg).
