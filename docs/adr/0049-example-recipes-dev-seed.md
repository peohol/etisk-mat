# ADR 0049: Dev-seed av eksempeloppskriftene med deterministiske UUID-er

- **Status:** akseptert
- **Dato:** 2026-06-11

## Kontekst

Brukervurderinger (`user_ratings`, ADR 0043) og favoritter (`favorites`, ADR 0046) er koblet til
oppskrifter: `user_ratings.recipe_id` har en hard fremmednøkkel mot `recipes(id)`. Web-appens
eksempeloppskrifter har til nå KUN eksistert som kode (`apps/web/src/data/`), ikke som rader i
databasen. Innloggede brukere kan dermed ikke vurdere/favorisere dem – det finnes ingen rad å peke
på.

Samtidig finnes et etablert, guarded dev-seed-mønster for Matvaretabellen-testimporten (ADR 0025):
dry-run som standard, eksplisitt opt-in for skriving, deterministisk UUIDv5-remapping av lesbare
fixture-id-er, idempotente upserts, manuell GitHub Actions-workflow mot `development`-miljøet.

## Beslutning

1. **Eksempeldataene flyttes til en egen pakke `@etisk-mat/example-data`** (de to håndlagde
   oppskriftene, den faktabaserte demo-oppskriften og de fem eksempelingrediensene + alias).
   Web-appen re-eksporterer fra pakken (`apps/web/src/data/*` er tynne re-eksporter), og dev-seeden
   bruker samme objekter. Én kilde til sannhet – DB-innhold og app-visning kan ikke drifte.
   Pakken slettes når ekte, kildebelagt innhold tar over.

2. **Eksempeloppskriftene seedes til dev-Supabase med samme guarded mønster** som
   Matvaretabellen-seeden (`packages/repository/src/import/exampleRecipesSeed.ts` +
   `exampleRecipesDevSeed.ts`, workflow `seed-example-recipes-dev.yml`, runbook
   `docs/runbooks/seed-example-recipes-dev.md`). Skrivingen går via de eksisterende
   Supabase-repositoryene (validering + referansesjekk + atomiske RPC-er) i FK-trygg rekkefølge:
   Matvaretabellen-importen først (demo-oppskriften refererer `ing-mvt-*`-ingrediensene), deretter
   kilde-snapshots → eksempelingredienser → oppskrifter.

3. **Ingrediens-identitet: Matvaretabellen-motparten er lagringsidentiteten.** `ingredients.slug`
   er unik i databasen, og eksempelingrediensene deler bevisst slug med de importerte
   Matvaretabellen-ingrediensene (ingredienslenker fra oppskriftssidene lander på de live
   ingredienssidene, som leses fra databasen). Konseptuelt er eksempel-`gulrot` og importert
   `gulrot` samme råvare. Oppskriftslinjer med en Matvaretabellen-motpart kanoniseres derfor til
   den importerte ingrediensen ved seeding (`exampleIngredientIdToMatvaretabellenId` i
   `@etisk-mat/example-data`); kun eksempelingredienser uten motpart (`egg`) seedes som egne rader
   (`isExampleData: true`). Web-appens visning er uendret (den leser fortsatt eksempeldataene fra
   koden).

4. **ID-strategi: deterministisk UUIDv5 i et delt namespace.** Fixture-id-ene remappes med samme
   mapper og samme faste namespace som Matvaretabellen-seeden (flyttet til
   `packages/repository/src/import/idMapping.ts` og eksportert fra pakkens index). Konsekvenser:
   - Re-kjøring upserter samme rader (idempotens) – ingen duplikater.
   - Kryssreferanser mellom seedene holder (demo-oppskriftens linjer treffer
     Matvaretabellen-radene).
   - App-laget kan beregne lagrings-id-en for en fixture-id uten databaseoppslag
     (`createFixtureIdToUuidMapper()`), som vurderings-/favoritt-funksjonene trenger.
   - Namespacet er en del av kontrakten: endres det, mister allerede-seedede dev-data koblingen.

5. **Invarianter håndheves i seeden:** alle oppskrifter/ingredienser er `isExampleData: true` og
   aldri `published` (domeneskjemaet + DB-constrainten håndhever det samme); hver oppskrift har
   kilde (snapshot); oppskriftslinjer uten kjent ingrediens-mål avvises før skriving.

## Alternativer vurdert

- **Tilfeldige UUID-er ved seeding + oppslagstabell:** krever ekstra lagring/oppslag for å koble
  app-id → DB-id, og re-seed ville duplisert. Avvist.
- **Slug som koblingsnøkkel i app-laget:** mulig for oppskrifter (unik slug), men løser ikke
  idempotens på tvers av re-kjøringer og gjelder ikke entiteter uten slug. UUIDv5-mapping er
  enklere og generell. (Slug brukes gjerne i URL-er; id-mappingen gjelder lagringskoblinger.)
- **Beholde eksempeldata i `apps/web` og duplisere i seeden:** to sannhetskilder med drift-risiko,
  eventuelt med synk-test. Pakke-uttrekk er like enkelt og fjerner problemet.

## Konsekvenser

- Vurderinger/favoritter kan bygges mot ekte FK-er (egne PR-er).
- `recipes`-tabellen får eksempeldata i dev – tydelig merket (`is_example_data=true`, status
  `draft`), aldri publisert. Produksjonspolicyen (UUID-krav) er uendret.
- Den flate `steps`-listen og linjene persisteres; `preparationSteps`/`cookingSteps` og strukturerte
  steg (ADR 0026/0027) er utenfor denne seedens omfang – web-appen viser fortsatt visningen fra
  koden.
- Integrasjonstesten `exampleRecipesSeed.pg.test.ts` kjører seeden mot ephemeral Postgres i CI
  (jobben `supabase-import`), så skjema-/RPC-drift fanges før en manuell kjøring.
