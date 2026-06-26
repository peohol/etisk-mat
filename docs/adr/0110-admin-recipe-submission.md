# ADR 0110: Admin «Ny oppskrift» – innsendt kandidat i Supabase-innboksen

- Status: Akseptert
- Dato: 2026-06-26
- Relaterte: visjonen i `docs/architecture/pipeline-admin-vision.md` (fase 1) og kartleggingen i
  `pipeline-admin-kartlegging.md`; ADR 0052 (oppskrifts-kandidat-statusmaskin), ADR 0102/0103
  (generalisert review-modell, «Supabase som fasit, filer som innboks»), ADR 0047 (Supabase Auth),
  ADR 0005 (repository-validering før lagring). CLAUDE.md-prinsipp 1 (provenance), 3 (Zod-validering).

## Kontekst

Visjonen krever at alle nye oppskrifter i første omgang legges inn av admin via admin-flaten: admin
limer inn/skriver en oppskrift i fritekst, og innsendingen lagres som en ubehandlet kandidat i
pipeline-innboksen med provenance, klar til at pipelinen plukker den opp.

Den eksisterende fil-innboksen (`data/pipeline/`) kan ikke brukes fra web-appen: **Vercel runtime-
filsystemet er read-only**, og prinsippet er at admin ikke redigerer JSON/filer manuelt. Skriving fra
admin må derfor gå via **Supabase + server actions**, konsistent med review-resolusjonene (ADR 0102).

## Beslutning

Innfør en admin-innsendt oppskriftskandidat som en Supabase-rad:

1. **Domenemodell** (`packages/domain/src/recipeSubmission.ts`): `RecipeSubmission` (Zod) med `id`,
   `rawText` (rå tekst, gjengitt uendret), valgfri `sourceTitle`/`sourceUrl`/`submittedBy`/`note`,
   `status` (`inbox` → `queued`/`discarded`) og tidsstempler. `buildRecipeSubmission(input, ctx)`
   bygger en validert innsending fra skjemaet; id/tidsstempler settes server-side, tomme valgfrie
   felter blir `undefined`. Statusen er bevisst ATSKILT fra fil-pipelinens `RecipeCandidateStatus`
   (ADR 0052) – dette er innboks-tilstanden før intaket.
2. **Migrasjon** (`recipe_submissions`): én rad per innsending; `status`-CHECK; RLS aktivert uten
   policyer (server-only via service_role), som øvrige admin-tabeller. Kjøres manuelt.
3. **Repository** (`SupabaseRecipeSubmissionRepository`, `@etisk-mat/repository`): `create` validerer
   mot `RecipeSubmission` og håndhever UUID-policy på `id` (produksjon); `list`/`setStatus`/`deleteById`.
   Insert (ikke upsert) – hver innsending er en ny kandidat. Web-factory i
   `apps/web/src/lib/supabase/recipe-submission.ts` (returnerer `null` uten Supabase → admin degraderer).
4. **Server action + UI** (`/admin/recipes/new`): fritekst-skjema → `createRecipeSubmission` med
   `assertAdminAction`, server-generert UUID + tidsstempel, skriv via repository. Siden viser innboksen
   (nyeste først). Lenket fra admin-forsiden.

### Hva dette IKKE gjør (bevisst, senere faser)

Ingen tolkning av teksten skjer her (ingen ekstraksjon/standardisering/kanonisering) – det er pipelinens
jobb. Selve **intaket** (at pipelinen leser `recipe_submissions` med status `inbox` og kjører dem
gjennom løypa, og setter `queued`) er en egen, senere fase. Crawling/automatisk kilde-oppdagelse er
ikke bygd; arkitekturen åpner for det (en crawler kan skrive samme tabell).

## Konsekvenser

- Admin kan nå opprette oppskrifter fra fritekst uten å røre filer/JSON, i tråd med «Supabase som
  fasit» og read-only runtime-FS.
- Ny tabell `recipe_submissions` + repository + server action, med domene- og repository-tester.
- **Manuell oppkobling (repo-eier):** kjør den nye migrasjonen mot Supabase-prosjektet (samme måte som
  de øvrige). Uten Supabase-env fungerer admin read-only og innsending lagres ikke (tydelig melding).
- Naturlig neste steg (fase 2/3): pipeline-intak av `inbox`-rader; review-deteksjoner og apply-laget.
