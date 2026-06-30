# ADR 0142: Sekundærflatene leser publiserte oppskrifter live; bundlet innsnevres (steg 2 – del C)

- Status: Akseptert
- Dato: 2026-06-30
- Relaterte: ADR 0141 (web leser publiserte oppskrifter live – del B; denne er oppfølgingen «del C»),
  ADR 0133 (seed publisert korpus til DB – steg 1), ADR 0136 (persistér visningsfelter), ADR 0132
  (admin-overlegg nøklet på fixture-id), ADR 0082 (admin godkjenner needs_review i appen), ADR 0085
  (skjul/slett-overlegg), ADR 0070/0071 (publiserte oppskrifter bakt inn som bundlet JSON). CLAUDE.md-
  prinsipp 1 (provenance), 3 (Zod-validering).

## Kontekst

Etter ADR 0141 (del B) leser de BRUKERRETTEDE lese-stiene de publiserte oppskriftene LIVE fra Supabase
per forespørsel, bak seamen `loadPublishedPipelineData()`. Den synkrone bundle-leseren
`loadStaticPipelineData()` (det innebakte `published-recipes.generated.json`, generert av
`scripts/sync-published-recipes.mjs`) ble BEVISST beholdt i v1 og brukt videre av (a) admin-/
ingrediens-sekundærflater, (b) testene, og (c) som degraderings-fallback uten Supabase.

Del C rydder resten: sekundærflatene som fortsatt LISTET/TELTE oppskrifter fra det statiske bundlet
flyttes til den live DB-stien, og bundlets rolle innsnevres og dokumenteres. Målet er at ingen
PRODUKSJONS-flate viser et frosset oppskrifts-bilde lenger – alt som lister/teller oppskrifter speiler
databasen, slik at man ikke lenger må kjøre `pnpm sync:recipes` for at admin skal se en nypublisert
oppskrift.

## Beslutning

### Per-flate-vurdering: live eller fortsatt statisk?

Hver konsument av `loadStaticPipelineData()` ble vurdert. Avgjørende skille: leser flaten OPPSKRIFTER
(skal være live), eller REFERANSEDATA (ingrediens-utkast/admin-bevis – synkron, frosset sti)?

**Flyttet til live DB (`publishedRecipes()` / `publishedRecipeViews()`):**

- **Ingrediensregister** (`/admin/ingredient-registry` – side + slett-handling): bruksopptellingen
  («N oppskrifter» / «ubrukt») og slett-vakten (`isIngredientUsed`) leser nå de live publiserte
  oppskriftene, så de speiler det faktiske korpuset (DB-fremmednøkkelen blokkerer uansett sletting av
  en referert rad).
- **Admin-oppskriftsliste** (`/admin/recipes`): «Synlige»-lista og tittel-oppslaget for skjul/slett-
  overlegg bygges fra de live publiserte oppskriftene.
- **Admin-dashboard-tellingen** (`loadAdminDashboard`): «Publiserte oppskrifter» telles fra
  `publishedRecipes()` (inkl. oppskrifter admin har godkjent i appen, ADR 0082).

Alle tre kjører allerede i async server-kontekst (`force-dynamic` / server actions), så omleggingen er
mekanisk. De arver `publishedRecipes()`-seamens id-bro (ADR 0141) og degraderer til bundlet uten
Supabase (dev/CI), så atferden i CI er uendret.

**Beholdt statisk (bevisst v1-avgrensning):**

- **Ingredienskatalogen** (`published-ingredients.ts`): eksporteres som en SYNKRON modul-konstant
  (`publishedIngredients`) som søk, handleliste og «Hva kan jeg lage» bruker synkront. Å gjøre den
  live/async ville rippet sync→async gjennom de flatene uten reell gevinst: katalogen er avledet
  REFERANSEDATA (de distinkte ingrediensene brukt i publiserte oppskrifter), alle linje-ingredienser
  er allerede seedet, og bundlet speiler DB-korpuset. «Brukes i»-listen på selve ingredienssiden er
  derimot ALLEREDE live (`recipesUsingIngredient(await publishedRecipeViews())`).
- **Ingrediens-utkast + admin-bevis + reviewable** (`ingredientDrafts`/`adminEvidence`/`reviewable`):
  dette er IKKE oppskrifts-innhold, men synkron referansedata som leses ved MODUL-INIT av det uendrede
  `pipelineRecipeView` (`mvtIngredientById`, `adminEvidenceByIngredientId`), ingredienskatalogen,
  veiledet matlaging (`guided-steps.ts`), live-substitusjoner og datalån-/substitusjons-admin. De kan
  ikke bli async uten å gi `pipelineRecipeView` injiserte kart – men ADR 0141 + denne oppgaven krever
  at `pipelineRecipeView`/`applyRecipeOverrideIfAny`/`scoresFromRecipeResult` holdes UENDRET. 5 stabile
  utkast (limesaft, kajennepepper, kjernemelk, pico de gallo, vaniljeekstrakt) + 0 admin-bevis er ekte
  referansedata med lav endringsfrekvens; å holde dem committet er riktig i v1.
- **Testene + degraderings-fallback:** ~15 web-tester slår opp eksakte skår/nærings-tall mot det
  statiske korpuset (kjører i Node), og `loadPublishedPipelineData()` faller tilbake til bundlets
  oppskrifter når Supabase mangler. Begge trenger en committet oppskrifts-fasit.

### Bundlets innsnevrede rolle – og hvorfor det IKKE slettes ennå

`published-recipes.generated.json` + `pnpm sync:recipes` BEHOLDES i v1, nå med en innsnevret og
dokumentert rolle: (a) degraderings-fallback for oppskrifts-lese-stiene uten Supabase, (b) synkron
referansedata (utkast/admin-bevis/reviewable) for den frosne skåringsstien + katalogen, og (c)
testfixtur. Full sletting er BLOKKERT av at (b) og (c) krever en synkron, prod-trygg, committet kilde:
web kan ikke lese `data/pipeline/` fra filsystemet i runtime på Vercel (selve grunnen til at bundlet
finnes, ADR 0071), og å gjøre den frosne skåringsstien eller den synkrone katalogen async ligger
utenfor avgrensningen. Sletting er derfor utsatt til en senere «del D» (sporet i `TODO.md`), der både
katalogen og referansedataen får en prod-trygg, ikke-oppskrifts kilde.

### Id-broens invariant-test – utsatt sammen med sletting

`recipe-id-bridge.test.ts` verifiserer i dag at `recipeFixtureIdForSlug(slug)` matcher den faktiske
fixture-id-en for ALLE oppskrifter i bundlet. Så lenge bundlet beholdes som fasit, er dette fortsatt
den autoritative kilden, og testen står uendret. Å re-peke den til et eget committet id-manifest nå
ville bare duplisert bundlets `(slug → fixture-id)`-par med en ny fil å holde i synk. Re-pekingen
gjøres derfor sammen med selve slettingen i del D (da manifestet faktisk erstatter en kilde i stedet
for å duplisere den).

### `recipes.external_id` som varig erstatning for broen – fortsatt utsatt

Vurdert på nytt og utsatt, som i ADR 0141: å lagre fixture-id-en i en `recipes.external_id`-kolonne
(migrasjon + RPC + mapper + re-seed) ville gjort DB selvbeskrivende og fjernet behovet for
`recipe-${slug}`+unntakskart-broen, men det er write-path-arbeid utenfor lese-omleggingen. Den
verifiserte broen (ADR 0141) dekker korpuset trygt i mellomtiden. Tas eventuelt sammen med del D.

## Konsekvenser

- Admin-flatene (ingrediensregister, oppskriftsliste, dashboard-telling) speiler nå det LIVE DB-
  korpuset i stedet for et frosset bundle-bilde. Man trenger ikke lenger kjøre `sync:recipes` for at
  disse skal reflektere en nypublisert/godkjent oppskrift; bundlet er rent fallback/referanse/fixtur.
- Id-nøklingen bevares: de migrerte flatene arver `publishedRecipes()`-seamens verifiserte id-bro, så
  overlegg/substitusjoner/vurderinger (nøklet på fixture-id, f.eks. `recipe-eggerore`) matcher fortsatt.
- Ingen migrasjon/re-seed/manuell handling kreves; endringen er web-intern og degraderer pent uten
  Supabase (dev/CI/tester upåvirket – flatene faller tilbake til bundlet).
- Gjenstår til del D (sporet i `TODO.md`): flytt ingredienskatalogen + den synkrone referansedataen til
  en prod-trygg ikke-oppskrifts kilde, slett `published-recipes.generated.json` + `sync:recipes`, og
  re-pek id-broens invariant-test til en committet fasit. Vurder `recipes.external_id` der.
- Verifisert med `pnpm lint`/`typecheck`/`test`/`build`.
