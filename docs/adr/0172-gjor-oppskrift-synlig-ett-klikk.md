# ADR 0172: «Gjør synlig i katalogen» – ett-klikks projisering av én publisert oppskrift

- Status: Vedtatt
- Dato: 2026-07-07
- Kontekst-arv: ADR 0047 (Supabase dev-prosjekt), ADR 0133 (dev-seed av publisert korpus),
  ADR 0141–0143 (web leser oppskrifter live fra DB), ADR 0156 (publisert-kilde vs. projeksjon),
  ADR 0157 (live-katalog-allowlist), ADR 0166 (admin-allowlist), ADR 0169 (Gresk salat publisert).

## Kontekst

Når en oppskrift publiseres i pipelinen får den `status: "published"` og legges på live-katalog-
allowlisten (ADR 0157). MEN den offentlige katalogen (`/oppskrifter`, `/sok`) leser oppskriftene
**live fra Supabase**, ikke fra pipeline-filene (ADR 0141–0143). Databasen seedes i dag KUN av en
manuell GitHub Actions-workflow (`seed-published-corpus-dev.yml`, `workflow_dispatch` med
`dry_run=false` + `allow_write=true` + `confirm_target=DEV`). Merge til `main` seeder **aldri**
databasen automatisk.

Resultat: en nettopp publisert oppskrift forsvinner fra vurderingskøen (den er ikke lenger
`needs_review`) uten å dukke opp i katalogen – den står **strandet** mellom de to. Dette rammet
konkret «Gresk salat» (ADR 0169, PR #496), som måtte gjøres live manuelt via seed-workflowen. Det
rammer alle nye publiseringer.

Det er uakseptabelt for en ikke-teknisk innholdsredaktør (CLAUDE.md, admin-flatens UX): de skal
aldri kjøre en workflow, en terminalkommando eller et Git-steg. En publisert oppskrift skal kunne
gjøres synlig med **ett klikk**.

## Beslutning

En admin-autentisert server-action **`makeRecipeLive`** som projiserer ÉN publisert oppskrift til den
live Supabase-katalogen umiddelbart, ved å **gjenbruke seed-logikken**. Knappen «Gjør synlig på
nettstedet» ligger på vurderings-/detaljsiden (`/admin/pipeline/[candidateId]`) for en publisert
oppskrift, og oppskriftene som venter listes på `/admin/gaps` («Klar til å vises i katalogen»).

### Delt projiseringsfunksjon (ikke duplisert seed-logikk)

Ny ren funksjon `projectPublishedRecipe` i `@etisk-mat/repository` (delt med `seedPublishedCorpus`):

- `prepareSinglePublishedRecipeProjection` forbereder HELE korpuset (`preparePublishedCorpusSeed`,
  med deterministiske UUID-er og bevart `external_id`, ADR 0144), og **smalner** til den ene
  oppskriften + akkurat det den refererer (dens kilde-record/snapshot + de pipeline-ingrediens-
  utkastene linjene peker på). Matvaretabellen-linjene FK-grunnlegges av den samme idempotente
  testimporten som full-seeden.
- Skriverekkefølgen (kilde-records → snapshots → utkast → oppskrift) er trukket ut i en delt
  `persistPreparedCorpus` som BÅDE full-seeden og projiseringen bruker – ingen duplisert rekkefølge.
- De samme invariantsjekkene (`collectInvariantErrors`) gjelder: dangling FK gir en feil og **ingen**
  skriving.
- Til forskjell fra full-seeden **avstemmer/sletter projiseringen ingenting** – den upserter kun denne
  ene oppskriften, så andre live oppskrifter er urørt. Idempotent (upsert).
- **Underoppskrifter (ADR 0120/0121):** siden `recipe_ingredients.sub_recipe_id` er en hard FK til
  `recipes`, tar projiseringen med den TRANSITIVE lukningen av refererte (publiserte) underoppskrifter
  + deres avhengigheter – ellers ville upserten feilet på FK-en (og admin fått en villedende «prøv
  igjen»). Codex-review PR #499.

**Krav for at en oppskrift kan gjøres synlig:** den og underoppskriftene i den må være `published` OG stå på den
committede live-katalog-allowlisten (`catalogReadiness`, ADR 0157, tillegg 26.12.2026). Ellers ville en senere **avstemmende** full seed slettet den igjen –
statusene `not_published` / `not_allowlisted` forklarer dette på menneskelig norsk i UI-et.

### Sikkerhetsvakter (arver dev-seed-garantiene)

`evaluateLiveProjectionGuard` **arver** dev-seed-vakten (`evaluateDevSeedGuard`, ADR 0133): vår opt-in
`ALLOW_LIVE_PROJECTION` mappes til dens `ALLOW_DEV_SEED`, og de samme kravene til Supabase-URL +
service-role-nøkkel gjelder. Handlingen er dessuten kun for admin (`assertAdminAction`, ADR 0166).

**Produksjonsvern i web-runtime – hvorfor NODE_ENV ikke er porten her:** dev-seed-vakten blokkerer
`NODE_ENV=production`. Det fungerer for CLI-seeden (kjøres i CI, der NODE_ENV ikke er production), men
Next **tvinger** `NODE_ENV=production` på ALLE deploys (også Vercel Preview). En NODE_ENV-basert port
ville derfor blokkert knappen overalt utenom lokal `next dev` – og NODE_ENV sier uansett ingenting om
Supabase-MÅLET. Vi sender derfor bevisst IKKE Next sin NODE_ENV inn i vakten. Produksjonsvernet er i
stedet den **eksplisitte opt-in-en**, som repo-eier scoper til ikke-produksjons-miljøer. Det finnes i
dag kun ett Supabase-dev/test-prosjekt (ADR 0047), og det finnes bevisst INGEN produksjons-seedvei
(prinsippet i CLAUDE.md står ved lag). En kill-switch `DISABLE_LIVE_PROJECTION=true` kan nødstoppe
handlingen.

Repo-eier aktiverer knappen ved å sette `ALLOW_LIVE_PROJECTION=true` i det (ikke-produksjons-)Vercel-
miljøet der katalogen skal kunne fylles (typisk Preview). Uten den svarer knappen ærlig at funksjonen
ikke er slått på i miljøet – ingen stille skriving.

## Alternativer vurdert

- **B – server-action dispatcher `seed-published-corpus-dev.yml` via GitHub-API:** gjenbruker eksakt
  eksisterende vei og holder DB fullstendig avstemt mot allowlisten, men er treg (full
  lint/typecheck/test-preflight), seeder HELE korpuset, og krever en GitHub-token i web-appen. Ikke
  «umiddelbar». Forkastet til fordel for den scoped, direkte projiseringen (A).
- **Automatisk synlig ved publisering (ingen knapp):** kunne latt review-flytens godkjenning gjøre
  oppskriften live automatisk. Attraktivt, men (1) publisering skjer i en senere pipeline-kjøring
  (ikke i web-runtime der service-role finnes), og (2) repo-eier ba eksplisitt om en **knapp**. En
  senere iterasjon kan legge automatikk oppå den samme `projectPublishedRecipe`-funksjonen.

## Konsekvenser

- Nye publiseringer kan gjøres synlige umiddelbart uten GitHub/terminal/Supabase – friksjonen fra
  ADR 0169/PR #496 er borte.
- Provenans/prinsippene står ved lag: ingen LLM-genererte tall, deterministiske UUID-er, bevart
  `external_id`. Projiseringen skriver kun rader seed-veien ellers ville skrevet.
- Å ta en oppskrift bort igjen er løst med «Skjul oppskriften»
  ([ADR 0085, tillegg 1.1.2027](0085-admin-ingredient-and-recipe-management.md)). Full avstemming mot allowlisten skjer fortsatt kun i full-seeden – projiseringen er additiv
  per design (den fjerner aldri andre oppskrifter).

## Oppdatering (2026-07-08): lasteindikator + tidsgrense

Etter at repo-eier slo på `ALLOW_LIVE_PROJECTION=true`, opplevdes knappen som «død»: intet skjedde
synlig ved klikk, ingen lasteindikator og hverken bekreftelse eller feilmelding. To uavhengige
årsaker:

1. **Manglende umiddelbar tilbakemelding.** Skjemaet manglet `FormBusyIndicator` (ADR/PR #503), så
   selve klikket ga ingen lasteindikator mens server-handlingen jobbet. Lagt til som barn inne i
   skjemaet.
2. **Serverless-timeout.** `makeRecipeLive` gjør en del sekvensielle databaseskrivinger (Matvare-
   tabellen-FK-grunnlaget + oppskriften) som kunne overskride standard-timeouten (10 s) på en
   serverless-funksjon. Da ble forespørselen drept før `finish()`/`redirect()` rakk å svare – derfor
   ingen melding i det hele tatt. Ruta `/admin/pipeline/[candidateId]` (som server-handlingen kjøres
   fra) får nå `export const maxDuration = 60`.
3. **Lasteindikatorens nødbrems (Codex P2).** `NavigationLoader` har en nødbrems (`ACTION_SAFETY_MS`,
   30 s) som skjuler indikatoren om en kaller glemmer å avslutte den. Med `maxDuration = 60` kunne en
   projisering på 30–60 s treffe nødbremsen og miste indikatoren mens den fortsatt jobbet – samme
   «ingen tilbakemelding»-hull på nytt. `startActionLoading`/`useActionLoading`/`FormBusyIndicator`
   tar nå en valgfri `safetyMs`/`slowActionMs`, og «Gjør synlig»-skjemaet setter den til 65 s (over
   rutas grense). Standardgrensen på 30 s er uendret for alle andre skjemaer.

## Oppdatering (2026-07-08, del 2): projisering grunnla hele Matvaretabellen-korpuset

Selv med `maxDuration = 60` traff en ekte projisering på previewen taket: knappen viste lasteindikatoren
i ~1 minutt og endte i feilgrensesnittet («Noe gikk galt»). Årsaken var skrivevolumet:
`projectPublishedRecipe` grunnla HELE Matvaretabellen-testkorpuset (~72 ingredienser + flere hundre
bevis + flere hundre attributt-provenanser + snapshots) på HVERT klikk, og `persistPhase` gjør
`findById` + `upsert` (to rundturer) per rad – tusenvis av sekvensielle Supabase-rundturer, som
overskrider ~60 s.

**Fikset (a):** projiseringen grunnlegger nå KUN de Matvaretabellen-ingrediensene oppskriften faktisk
trenger – de oppskriftslinjene peker direkte på, pluss utlånerne (ADR 0130) for de projiserte
datalån-utkastene – via en ny `retainIngredientIds`-smalning i `prepareMatvaretabellenTestImport`
(bevis/attributt-provenans/snapshots følger FK-lukningen). Den lånte NÆRINGEN beregnes uansett i kode
fra korpuset (ikke fra DB), så smalningen påvirker ikke skår eller visning; utlåneren grunnlegges kun så
«lånt fra X»-lenken peker på en ingrediens som finnes. Full-seeden (`seedPublishedCorpus`) grunnlegger
fortsatt hele korpuset (uendret; `retainIngredientIds` er da `undefined`).

**Fikset (b):** smalningen alene holdt ikke – hver Matvaretabellen-ingrediens drar med seg bevis +
attributt-provenans som Supabase-repoene validerer med FLERE ekstra rundturer per rad, så selv ~10
ingredienser ble ~1 min. Korpuset er stabilt referansedata som normalt alt ligger i dev-databasen (full-
seed-workflowen har kjørt), så projiseringen sjekker nå hvilke av de refererte ingrediensene som MANGLER
(`findById`) og grunnlegger KUN dem. Når korpuset alt finnes (normaltilfellet) skrives ingen
Matvaretabellen-rader – bare selve oppskriften + dens utkast/kilde – og projiseringen tar sekunder. Den
delte invariantsjekken validerer mot ingrediensene som finnes ETTER grunnlegging (eksisterende ∪
nyskrevne), så en linje som peker på en ingrediens som verken finnes eller lot seg grunnlegge fortsatt
fanges (ingen villedende «prøv igjen»).

## Tillegg 29.12.2026: nye versjoner av synlige oppskrifter

«Gjør synlig» forsvant når oppskriften var synlig, så en rettet oppskrift kunne ikke nå leserne. Admin sammenligner nå
`updatedAt` i køen med versjonen på nettstedet og viser alle nyere med én knapp (`showNewVersions`). Skrivingen er den
samme som før, én oppskrift om gangen (`openLiveProjector`), og stopper etter 40 sekunder, så resten tas med neste klikk.
Se [ADR 20261229-st09](20261229-st09-fremgangsmate-utstyr-og-ingredienslinjer-etter-praktisk-nytt.md) pkt. 15.

## Oppdatering (2027-01-01): alle klare oppskrifter med ett klikk

`/admin/gaps` har også en knapp som gjør alle de klare oppskriftene synlige. Den viser bare
oppskrifter som sto i lista redaktøren så, og som fortsatt er klare. Den bruker samme vakt, datakrav og tidsgrense som knappen for nye versjoner. Redaktøren trykker fortsatt selv.

## Tillegg 1.1.2027: skjulte oppskrifter (#612)

En oppskrift redaktøren har skjult eller slettet, tilbys ikke i noen av listene, og `openLiveProjector` skriver den ikke.
Den ville fortsatt vært usynlig, og siden kunne ikke ærlig sagt at den var synlig. Den må vises igjen først.
