# ADR 0027: Lagring av veiledede steg og kobling til oppskrift (matlagingsmodus fase 3)

- Status: Foreslått (design før implementasjon)
- Dato: 2026-06-09

## Kontekst

`RecipeStep` finnes som en isolert, validert datakontrakt (ADR 0026). To produsenter finnes allerede:
den deterministiske `buildGuidedSteps` (`@etisk-mat/scoring`) og en versjonert agent-prompt
(`guided-step-generation@0.1.0`, `@etisk-mat/prompts`). UI-et (`/recipes/[slug]/cook`) bruker stegene.

Per i dag bygges stegene **on-the-fly** fra eksempeloppskriftene og lagres ikke. For DB-oppskrifter (og
for agent-genererte/menneske-reviewde steg) trenger vi en **persistensmodell** og en kobling til
`Recipe`. Dette notatet tar beslutningene før koding, slik at implementasjonen blir rask og trygg.

Dagens skjema (ADR 0015): `recipes` (uuid-PK, `source_snapshot_id`-FK, `steps text[]` for fritekst),
`recipe_ingredients` med komposittnøkkel `(recipe_id, position)`, `on delete cascade`, RLS, og en
atomisk RPC `insert_recipe_with_ingredients`.

## Beslutninger

1. **Egen tabell `recipe_steps`** (ikke en JSON-klatt på `recipes`, ikke utskifting av `steps text[]`).
   Speiler `recipe_ingredients`:
   - Komposittnøkkel `(recipe_id, position)` der `position` = domenets `RecipeStep.order` (unngår det
     reserverte ordet `order`). `recipe_id` → `recipes(id) on delete cascade`. RLS server-only.
   - Skalarkolonner: `step_id text`, `kind text` (CHECK mot vokabularet i ADR 0026), `text text`,
     `timer jsonb null` (`{durationSeconds,label,optional}`), `sensory_cue text null`.
   - Liste-/strukturfelt som `jsonb`: `ingredient_refs`, `equipment`, `depends_on`.
   - `provenance_run_id uuid null references provenance_runs(id)` (hvilken kjøring som produserte stegene).
2. **`Recipe`-skjemaet endres IKKE.** Veiledede steg lastes/lagres via et eget
   `SupabaseRecipeStepRepository` (nøklet på `recipe_id`), slik at den eksisterende recipes-RPC-en og
   `Recipe`-kontrakten står urørt (lav blast-radius). Appen komponerer oppskrift + steg ved behov.
   `Recipe.steps` (fritekst) beholdes som fallback/menneskelesbar kilde.
3. **Atomisk erstatning.** En RPC `replace_recipe_steps(recipe_id uuid, steps jsonb)` sletter og
   setter inn alle steg for én oppskrift i én transaksjon (samme mønster som recipes/attributter).
4. **`ingredientRefs.recipeIngredientPosition`** kan ikke være en ekte FK (ligger i `jsonb`). Repository-
   laget **pre-sjekker** at hver refererte posisjon finnes i `recipe_ingredients(recipe_id, position)`
   før skriving (samme pre-sjekk-policy som ADR 0020). DB forblir autoritativ via cascade på `recipe_id`.
5. **Provenance og review.** Agent-genererte steg er en modell-vurdering: de produseres som en
   `ProvenanceRun` med en NY, generell run-type **`guided_step_generation`** (liten CHECK-migrasjon,
   speiler `source_import` fra ADR 0024). `confidence` og `status` fra prompt-konvolutten (PR #67) bæres
   av kjøringen/outputen, ikke av det enkelte steget. Steg er **`needs_review`** til de er godkjent; UI
   skal markere ikke-godkjente steg tydelig og aldri behandle dem som autoritative.
6. **Deterministisk baseline vs. agent.** `buildGuidedSteps` forblir en provenance-fri baseline for
   visning/utvikling. Lagrede steg kommer fra agent + review (eller manuelt). De to deler `RecipeStep`-
   kontrakten og konvolutt-formen, så de er utskiftbare for UI-et.

## Konsekvenser

- Persistensen følger det etablerte mønsteret (komposittnøkkel, cascade, atomisk RPC, RLS, pre-sjekk),
  så implementasjonen blir en migrasjon + radmapping + repository + RPC-test i CI – uten å røre
  eksisterende tabeller.
- `Recipe` og recipes-RPC er uendret; ingen risiko for regресjon i oppskriftslagringen.
- Migrasjons-CI (`supabase/test/`) må verifisere `recipe_steps`-tabell, RLS, RPC og EXECUTE-policy.

## Bevisst utelatt nå

Ingen kode/migrasjon i dette notatet. Rekkefølge ved implementering: (a) migrasjon + RPC, (b) radmapping
+ `SupabaseRecipeStepRepository` + pre-sjekk, (c) `guided_step_generation` run-type, (d) lese-/skrive-vei
i appen (etter at designet fra Claude Design er slått sammen, så UI-delen tilpasses det nye designet).

## Alternativer vurdert

- **`guidedSteps jsonb` på `recipes`:** forkastet – mindre spørrbart, bryter med den relasjonelle
  linjemodellen, og ville tvunget endring i recipes-RPC/`Recipe`-kontrakten.
- **Embedde steg i `Recipe`-domenet (`recipe.guidedSteps`):** utsatt – ville koblet steg-livssyklus til
  recipes-lagringen; et eget repository gir lavere blast-radius og uavhengig review-flyt.
