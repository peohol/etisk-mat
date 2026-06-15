# ADR 0082: Admin-review av oppskrifts-import-køen i Supabase

- Status: Akseptert
- Dato: 2026-06-15
- Relatert: ADR 0052 (kandidat-statusmaskin), ADR 0059 (admin-dashbord), ADR 0062 (admin-review av
  ingredienser), ADR 0066 («Supabase som fasit, filer som innboks»), ADR 0070 (publiseringsgaten)

## Kontekst

Pipelinen stopper oppskriftskandidater med status `needs_review` når den deterministiske
publiseringsgaten (ADR 0070) holder dem tilbake – som regel fordi datagrunnlaget er for tynt (lav
confidence eller manglende kilder for enkelte dimensjoner). Admin-dashbordet (ADR 0059) viste disse
read-only: man kunne se at «Lasagne» sto til vurdering, men ikke faktisk **gjøre** noe med den.

Repo-eier vil kunne vurdere en slik oppskrift fra admin-flaten – se hvorfor den ble holdt tilbake,
lese selve oppskriften og skårene, og så enten godkjenne den for publisering eller forkaste den –
uten å redigere JSON-filer. Dette er nøyaktig samme mønster som ingrediens-reviewkøen (ADR 0062),
overført til oppskrifter.

Siden Vercels filsystem er read-only i runtime, MÅ admins avgjørelse lagres i Supabase, ikke i
fil-køen. Fil-pipelinen forblir importens arbeidsbenk (rå kandidater med full provenance), mens
admins beslutninger lever i Supabase.

## Beslutning

### 1. Domenemodell `RecipeReviewDecision`

Én admin-avgjørelse per kandidat i køen: `decision` ∈ {`approved`, `rejected`}, med valgfri
`reviewedBy`/`notes`. `candidateId` er `RecipeCandidate.id` (UUID i produksjon) – en referanse til
fil-køen, bevisst uten hard FK. Ren hjelpefunksjon `pendingReviewCandidateIds` regner køen
(kandidater uten beslutning), slik at admin-dashbordet kan trekke fra det som allerede er vurdert.

To utfall holder for `needs_review`: statusmaskinen (ADR 0052) tillater `needs_review → reviewed`
(godkjenn – fortsett mot publisering) og `needs_review → rejected` (forkast). «Hold / vent på mer
data» er rett og slett fraværet av en beslutning (kandidaten blir stående i køen).

### 2. Supabase-tabell `recipe_review_decisions`

Én rad per kandidat (`unique (candidate_id)`), CHECK på `decision`-vokabular. RLS aktivert uten
policyer (server-only via service_role), konsistent med øvrige tabeller; admin-auth-policyer kommer
når admin-innlogging tas i bruk. Migrasjonen verifiseres i CI (`migrations`-jobben mot ephemeral
Postgres + `verify.sql`).

### 3. Repository

`SupabaseRecipeReviewDecisionRepository` (Store-port + Supabase-adapter, samme mønster som
`SupabaseIngredientReviewDecisionRepository`): validerer mot domeneskjemaet før skriving, UUID-policy
på beslutningens egen `id`, upsert på `candidate_id` (ny avgjørelse erstatter forrige).

### 4. Admin-UI

- `/admin/pipeline` lenker hver `needs_review`-kandidat til en review-detaljside og viser admins
  beslutning hvis den finnes.
- `/admin/pipeline/[candidateId]` samler alt admin trenger for å vurdere: **hvorfor** den ble holdt
  tilbake (publiseringsgatens blockers + skeptikerens påkrevde handlinger), skårene (grovt estimat
  med confidence), forklaringen i klart språk, og selve oppskriften (kilde-ingredienslinjer +
  fremgangsmåte). Nederst tar admin avgjørelsen (Godkjenn/Forkast + notat).
- Server-actions (`decideRecipe`/`undoRecipeDecision`) skriver til Supabase via service_role.

Kandidatdetaljene leses fra fil-køen per forespørsel (samme degraderingsmønster som ingrediens-
reviewkøen: `available: false` når køen mangler).

## Konsekvenser

- Admin kan nå faktisk vurdere en oppskrift fra appen, ikke bare se at den venter.
- Beslutningen er **registrering av en verdikt**; selve effektueringen skjer i et eget pipeline-steg.

### Effektuering: `pnpm pipeline apply-recipe-reviews`

En CLI-/Routine-kjørbar kommando (`apps/worker/src/pipeline/applyRecipeReviewsCli.ts`) leser
beslutningene fra Supabase og REALISERER dem på fil-køen, deterministisk og idempotent:

- `approved` → kandidaten avanseres `needs_review → reviewed → published`, og oppskriftsutkastet får
  status `published` med skårene påført (nøyaktig som auto-publiseringen i review-steget,
  `runReviewStep`). Deretter baker `pnpm --filter @etisk-mat/web sync:recipes` oppskriften inn i
  web-bunten (ADR 0070/0071), og en commit + deploy gjør den synlig.
- `rejected` → kandidaten avanseres `needs_review → rejected` og arkiveres som `RejectedCandidate`
  (`reason: manual`), så kilden ikke vurderes på nytt.
- Den rene planleggeren (`planRecipeReviewApplication`) er enhetstestet; kandidater som ikke står til
  vurdering (allerede anvendt/ukjent) hoppes over, så kjøringen er trygg å gjenta. Beslutningsradene
  beholdes som revisjonsspor (kandidat-id-ene er tilfeldige UUID-er, ingen gjenbruksfare slik som
  ingrediensenes deterministiske `ing-<slug>`).

GJENSTÅR: admin-auth; å trigge `apply-recipe-reviews` + `sync:recipes` automatisk (Routine) i stedet
for manuelt; redigering av ferdige oppskrifter fra admin-flaten.

- Konsistent med ADR 0062/0066: filer = innboks/arbeidsbenk, Supabase = fasit.
