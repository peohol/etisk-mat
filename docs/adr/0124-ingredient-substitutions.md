# ADR 0124: Oppskrift-scopede ingrediens-substitusjoner (linjenivå), distinkt fra globale brukerpreferanser

- Status: Akseptert
- Dato: 2026-06-28
- Relaterte: ADR 0045 (globale brukerpreferanser / `SubstitutionRule`), ADR 0026/0104 (`RecipeStep`,
  `recipeIngredientPosition`-referansemønster), ADR 0120 (`subRecipeId` på `RecipeIngredient`),
  ADR 0009 (id-strategi). CLAUDE.md-prinsipp 1 (provenance), 3 (validering), 5 (confidence), 9
  (deterministiske tall vs. LLM-tolkning).

## Kontekst

Fase 7 (se `TODO.md`) skal gi brukeren konkrete **substitusjoner for en bestemt oppskriftslinje** –
f.eks. «bytt smør → olivenolje» på linje 3 i en kakeoppskrift – vist i ingredienslista og i
matlagingsmodus («cook-mode»).

Det finnes allerede et substitusjons-spor i plattformen, men det dekker noe ANNET:

- **Globalt spor (ADR 0045):** `SubstitutionRule` inne i `IngredientPreferences`
  (`packages/domain/src/ingredientPreferences.ts`) sier «erstatt kategori/ingrediens X med ett av
  alternativene» på tvers av HELE korpuset. Det brukes av `matchRecipesByPantry`
  (`recipeMatching.ts`) og UI-en `PantryMatcher.tsx`, og lagres per bruker i `user_preferences`
  (`userPreferencesRepository.ts`). Dette er **brukerens egne, globale preferanser** for å rangere
  «hva kan jeg lage» og unngå uønskede ingredienser. Ingen kilde, ingen confidence – det er personlig
  tilpasning, ikke publiserbart innhold.

Fase 7 gjelder det motsatte: et alternativ knyttet til ÉN konkret linje i ÉN oppskrift, som skal
VISES som redaksjonelt innhold ved siden av oppskriften. Det er en distinkt modell, ikke en utvidelse
av de globale reglene.

## Beslutning

Innfør en ny, oppskrift-scopet domenemodell `IngredientSubstitution` som **kildebelagte
oppskriftsdata** – på linje med ingredienser og skårer, og distinkt fra de globale
brukerpreferansene.

Repo-eier bekreftet retningen (2026-06-28): linjenivå-substitusjoner er kildebelagt/redaksjonelt
innhold på selve oppskriften, ikke brukerens egne per-oppskrift-valg. KI-agent-forslag er bare MÅTEN
slike data lages på – de går gjennom review og ender uansett som kildebelagt oppskriftsdata før
publisering. Brukerens egne per-oppskrift-valg kan komme som et SEPARAT lag senere uten å endre denne
modellen.

### 1. Scope og identitet

En `IngredientSubstitution` hører til ÉN oppskrift (`recipeId`) og peker på ÉN ingredienslinje via
`recipeIngredientPosition` (0-basert, = DB-nøkkelen `(recipe_id, position)`). Vi refererer linjens
POSISJON, ikke `ingredientId`, av nøyaktig samme grunn som `StepIngredientRef` (ADR 0026): samme
ingrediens kan forekomme på flere linjer (olje til steking OG til dressing), og en substitusjon må
vite NØYAKTIG hvilken linje den gjelder.

### 2. Alternativer

Substitusjonen bærer en prioritert liste `alternatives` (minst ett). Hvert alternativ peker på en
erstatnings-ingrediens (`ingredientId`) med valgfritt `ratio` (mengdeforhold mot originalen, 1,0 =
1:1) og valgfritt `note` (tilberedningsnotat/forbehold på norsk bokmål). Lista er per-alternativ
rikere enn de globale reglenes `toIngredientIds: Id[]`, fordi en konkret linje-substitusjon kan kreve
mengdejustering og kontekst.

### 3. Ikke-forhandlelige prinsipper

- **Provenance (prinsipp 1):** `source: SourceMetadata` er PÅKREVD, som på `Recipe`. Eksempel-/
  placeholderdata merkes `isExampleData: true` og kan ikke ha status `published` (samme `refine` som
  `Recipe`).
- **Confidence (prinsipp 5):** `confidence` i `[0, 1]` er påkrevd.
- **Livssyklus:** `status` (`draft`/`needs_review`/`published`) gjenbrukes, og valgfri
  `provenanceRunId` kobler til pipeline-kjøringen som produserte substitusjonen (jf. `Recipe`).
- **LLM kun til tolkning (prinsipp 9):** en KI-agent kan FORESLÅ substitusjoner (tekst-tolkning), men
  forslaget valideres mot dette skjemaet og går gjennom review før `published`. Eventuelle numeriske
  fakta (f.eks. mengdeforhold avledet av masse) hentes deterministisk, ikke produseres fritt av en LLM.

## Konsekvenser

- Linjenivå-substitusjoner blir kildebelagt, versjonerbart oppskriftsinnhold som passer rett inn i
  den eksisterende review-/publiseringsflyten (prinsipp 1–5).
- De globale brukerpreferansene (ADR 0045) er urørt og fortsetter å styre «hva kan jeg lage»-matching.
  De to sporene er bevisst adskilt: globalt/personlig vs. oppskrift/redaksjonelt.
- Rent additivt: ingen eksisterende skjema, persistens eller UI endres i denne ADR-en. Senere slices
  (egne PR-er) tar modellen i bruk: scoring/cook-mode-integrasjon, DB-migrasjon + repository, og UI.

## Implementasjon (slices)

1. **Denne PR-en:** domenemodellen `IngredientSubstitution` (`packages/domain/src/ingredientSubstitution.ts`)
   + Vitest-test + eksport. Additivt og isolert – ingen DB/UI/pipeline.
2. Senere: scoring-/cook-mode-integrasjon (vis alternativene i ingredienslista og matlagingsmodus).
3. Senere: DB-migrasjon (`ingredient_substitutions`) + repository.
4. **KI-agent-FORSLAG (frakoblet slice):** versjonert prompt `substitution-suggestion@0.1.0`
   (`packages/prompts`) + domeneskjema `SubstitutionSuggestionResult` (konvolutt, agent-vurdering,
   aldri `published` direkte) med `substitutionSuggestionSchemaFor(lineIngredientIds)` bundet til
   oppskriftens linjer (avviser forslag på ugyldig posisjon og «erstatt X med X») + ny run-type
   `substitution_suggestion` (migrasjon på `provenance_runs.run_type`-CHECK) + frakoblet workflow
   `suggestSubstitutions(input, client)` i `apps/worker` på samme mønster som de øvrige agentene
   (bygg prompt → `runAgent` → valider → `ProvenanceRun`). Ingen nettverk/persistens; tar en injisert
   `ModelClient` (stub i test). Holder LLM til tekst-tolkning – ingen deterministiske faktatall
   (prinsipp 9). Output går gjennom review før det ev. blir en publisert `IngredientSubstitution`.
5. **Review→persistens-bro (domene-primitiv):** `buildSubstitutionFromSuggestion(suggestion, ctx)`
   gjør ETT godkjent agent-forslag om til en validert, persisterbar `IngredientSubstitution`. Den
   delegerer til `buildIngredientSubstitution` (samme validering, http(s)-gate og `manual_entry`-kilde
   som den manuelle admin-stien) og knytter på `provenanceRunId` for sporbarhet til agent-kjøringen.
   **Kilde-arkitektur:** et agent-forslag har INGEN egen kilde – `SourceType` har ingen «modell»-verdi,
   og prinsipp 1 krever provenance. Derfor FESTER review-/godkjenningssteget en ekte kilde (admin
   oppgir tittel/URL); agent-runen spores via `provenanceRunId`. Dette er nettopp hvorfor forslag må
   gjennom review før de blir publiserbart innhold.
6. Senere: wiring inn i orkestrator/pipeline + admin-review-UI (lagre agent-forslag som review-
   kandidater, forhåndsfyll godkjenningsskjemaet fra forslaget). Avhenger av modell-tilkobling i drift
   (ADR 0053-håndtrykket).

## Alternativer vurdert

- **Brukerens egne valg per oppskrift (lagret i `user_preferences`):** avviker fra provenance-prinsippet
  for publisert innhold og blander seg med det globale sporet. Forkastet som PRIMÆR modell – kan bli et
  eget, separat lag senere uten å endre denne.
- **Bare utvide de globale `SubstitutionRule`-ene (ADR 0045):** enklest, men dekker ikke Fase 7-målet
  (konkrete alternativer for en BESTEMT linje, vist i ingredienslista/cook-mode). Forkastet.
- **Referere linjen via `ingredientId` i stedet for posisjon:** tvetydig når samme ingrediens står på
  flere linjer. Forkastet til fordel for `recipeIngredientPosition` (samme valg som ADR 0026).
