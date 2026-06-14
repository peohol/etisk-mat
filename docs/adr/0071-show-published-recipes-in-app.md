# ADR 0071: Vis publiserte oppskrifter i appen (og fjern eksempel-oppskriftene)

- Status: Akseptert
- Dato: 2026-06-14
- Relatert: ADR 0070 (første publiserte oppskrift), ADR 0069 (miljøskår i pipelinen), ADR 0053
  (fil-basert pipeline-kø), ADR 0059 (admin leser pipeline-køen ved bygg)

## Kontekst

Pipelinen produserer nå ekte, publiserte oppskrifter (ADR 0070), men web-appen viste fortsatt bare
eksempel-/demo-oppskrifter (`@etisk-mat/example-data` + den faktabaserte demoen). Repo-eier vil at
appen skal vise de faktiske publiserte oppskriftene og fjerne eksemplene fra visningen, og at hver
oppskriftsside skal vise «Sist oppdatert dd.mm.åååå».

## Beslutning

### 1. Visningskilde = publiserte pipeline-oppskrifter

`apps/web/src/data/published-recipes.ts` leser `data/pipeline/recipes/` ved BYGGETIDSPUNKTET og
returnerer oppskriftene med status `published` (validert mot Recipe-skjemaet). `recipeViews` bygges nå
fra disse via `pipelineRecipeView`, i stedet for fra eksempel-/demo-dataene. Ingrediensnavn/-kategori
slås opp i Matvaretabellen-korpuset, og skårene beregnes på nytt med de godkjente *-recipe@1.0.0-
formlene over helse- (Matvaretabellen) og miljøbevis (`@etisk-mat/impact`) – samme grunnlag som
pipelinen brukte.

Eksempel-DATAENE beholdes (de brukes fortsatt av dev-seeden og ingrediens-/metode-sidene), men de er
ikke lenger en del av oppskriftsvisningen.

### 2. «Sist oppdatert»

`RecipeView` får `updatedAt` (oppskriftens `updatedAt`; ved publisering = publiseringsdato). Nederst på
oppskriftssiden vises «Sist oppdatert dd.mm.åååå». Når innhold eller skårer senere oppdateres (f.eks.
av oppdateringsagenten, ADR 0068), oppdateres `updatedAt` og dermed datoen. Den gamle bunnteksten
«Hele oppskriften er eksempeldata» er fjernet (oppskriftene er ekte nå); skåre-usikkerheten formidles
fortsatt via «grovt estimert»-forbeholdene.

### 3. Vercel-bunting

De dynamiske oppskrifts-rutene leser køen i runtime, så `next.config` forankrer fil-tracing i repo-
roten og bunter `data/pipeline/recipes` + `ingredients` inn i serverless-funksjonene
(`outputFileTracingIncludes`). Lokalt og ved bygg leses filene direkte.

## Konsekvenser

- Appen viser nå «Rød linsegryte med gulrot» (den publiserte retten) med reelle, kildebelagte skårer,
  og «Sist oppdatert»-dato. Eksempel-oppskriftene er borte fra visningen.
- Diett-merker (Vegansk/Vegetarisk) utledes fra ingrediensenes kategorier (Matvaretabellen bærer ikke
  diett-flagg).
- Avgrensninger: ingrediens-detaljsidene viser fortsatt eksempel-ingrediensene (ikke `ing-mvt-*`), så
  oppskriftens ingredienser lenker ikke til detaljsider ennå; per-porsjon-næringstabell vises ikke for
  pipeline-oppskrifter ennå (kun skårene). `factual-nutrition.ts` er ikke lenger i visningen, men
  beholdes inntil videre. Disse er naturlige oppfølginger.
