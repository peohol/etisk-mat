# ADR 0062: Admin-review av ingrediens-import-køen i Supabase

- Status: Akseptert
- Dato: 2026-06-13
- Relatert: ADR 0047 (Supabase), ADR 0056 (kanonisering/utkast), ADR 0059 (admin-dashbord),
  ADR 0014 (Supabase-ingredienser)

## Kontekst

Pipelinen produserer ingrediens-utkast (`create_new`) og usikre kanoniseringer (`needs_review`)
som et menneske må vurdere. Admin-dashbordet (ADR 0059) viser køen read-only. Repo-eier vil at admin
skal kunne HANDLE (godkjenne, velge match, forkaste) uten å redigere JSON-filer, og valgte
arkitekturen **«Supabase som fasit, filer som innboks»**: fil-pipelinen forblir importens arbeidsbenk
(rå kandidater), mens admins avgjørelser – og etter hvert publisert data – lever i Supabase, som
web-appen leser fra (ADR 0047). Siden Vercels filsystem er read-only i runtime, MÅ admin-skriving
gå til Supabase, ikke til filer.

## Beslutning

Denne ADR-en dekker FØRSTE byggekloss: **persistens for admins review-beslutninger**.

### 1. Domenemodell `IngredientReviewDecision`

Én admin-avgjørelse per ingrediens i køen: `decision` ∈ {`approved_new`, `matched_existing`,
`rejected`}, valgfri `matchedIngredientId` (påkrevd og kun ved `matched_existing`, håndhevet av Zod),
`reviewedBy`/`notes`. `ingredientId` er pipeline-utkastets lesbare id (tekst, f.eks. `ing-vann`) – en
referanse til fil-køen, bevisst uten hard FK. Ren hjelpefunksjon `pendingReviewIngredientIds` regner
køen (kandidater uten beslutning).

### 2. Supabase-tabell `ingredient_review_decisions`

Én rad per ingrediens (`unique (ingredient_id)`), CHECK på `decision`-vokabular og at
`matched_ingredient_id` følger avgjørelsen. RLS aktivert uten policyer (server-only via service_role),
konsistent med øvrige tabeller; admin-auth-policyer kommer når admin-innlogging tas i bruk.
Migrasjonen verifiseres i CI (`migrations`-jobben mot ephemeral Postgres + `verify.sql`).

### 3. Repository

`SupabaseIngredientReviewDecisionRepository` (Store-port + Supabase-adapter, samme mønster som
`SupabaseUserRatingRepository`): validerer mot domeneskjemaet før skriving, UUID-policy på
beslutningens egen `id` (produksjon), og `upsert` på `ingredient_id` («ny avgjørelse erstatter
gammel»). `ingredientId`/`matchedIngredientId` er tekst-referanser til fil-køen/korpus og
policy-sjekkes ikke.

## Konsekvenser

- Admin-handlingene har nå et skrivbart, validert lager. NESTE byggekloss er admin-UI-et: review-kø
  på `/admin` med match-velger (eksisterende kanoniske ingredienser sortert etter kategori) +
  server actions som kaller dette repositoryet via service-role-klienten.
- Senere: når en beslutning er `approved_new`/`matched_existing`, skrives/peker den faktiske
  ingrediensen inn i Supabase `ingredients` (ADR 0014), og publiseringsflyten leser derfra.
- MANUELT (repo-eier): migrasjonen må kjøres mot dev-Supabase (workflow «Supabase dev-migrering»),
  som tidligere migrasjoner.
