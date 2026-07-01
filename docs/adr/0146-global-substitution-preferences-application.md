# ADR 0146: Anvendelse av globale bytte-preferanser i oppskrifts- og cook-visningen

- Status: Akseptert
- Dato: 2026-07-01
- Relaterte: ADR 0045 (globale brukerpreferanser / `SubstitutionRule` + `matchRecipesByPantry`),
  ADR 0124 (kildebelagte, oppskrift-scopede linjesubstitusjoner – bevisst ADSKILT fra dette),
  ADR 0048 (user_preferences-skjema). CLAUDE.md-prinsipp 1 (provenance), 6 (norsk bokmål).

## Kontekst

Fase 7 (se `TODO.md`) har to distinkte substitusjons-spor:

1. **Kildebelagte linjesubstitusjoner (ADR 0124):** «bytt smør → olivenolje på linje 3». Dette er
   redaksjonelt, kildebelagt oppskriftsinnhold med `confidence` + `SourceMetadata`, review-/
   publiseringsflyt. KOMPLETT ende-til-ende (agent → review → visning + cook).
2. **Globale brukerpreferanser (ADR 0045):** en innlogget bruker sier «bytt ALLTID X → Y for meg».
   Dette er brukerens EGET valg – ingen kilde, ingen confidence, ingen publisering. Domenemodellen
   (`SubstitutionRule` inne i `IngredientPreferences`) finnes allerede, lagres allerede per bruker i
   `user_preferences` (jsonb, RLS `auth.uid() = user_id`), og BRUKES allerede av `matchRecipesByPantry`
   («hva kan jeg lage»). Men den kan i dag KUN styres via en demo-bryter i `PantryMatcher`
   («erstatt kjøtt/fisk med vegetariske alternativer»), og den ANVENDES ikke når man ser på selve
   oppskriften eller i matlagingsmodus.

Denne ADR-en dekker det som gjenstår for spor 2: at brukeren kan legge inn/fjerne sine egne globale
bytteregler på `/konto`, og at oppskrifts- og cook-visningen ANVENDER dem per forespørsel.

## Beslutning

### 1. Ingen ny datakontrakt – gjenbruk `SubstitutionRule`

De globale bytteprefansene er allerede fullt modellert (`SubstitutionRule.fromIngredientId` /
`fromCategory` → `toIngredientIds`) og persisteres allerede i `user_preferences.ingredients`.
Vi innfører INGEN ny tabell og INGEN ny migrasjon; vi bygger videre på det eksisterende
user_preferences-mønsteret (RLS, per innlogget bruker, «DB vinner» for innloggede, localStorage
ellers – jf. `usePreferences`).

### 2. Ren, testbar anvendelses-kjerne (`applyGlobalSubstitutions`)

En ny ren funksjon i `packages/domain` (`globalSubstitutions.ts`) tar oppskriftens ingredienslinjer
(minimal `{ ingredientId, category? }`-form) + brukerens `substitutions` og returnerer per-linje hvilke
bytter som skal ANVENDES. Deterministisk:

- **Presedens:** en eksakt ingrediens-regel (`fromIngredientId`) vinner over en kategori-regel
  (`fromCategory`) på samme linje. Innen samme type vinner første regel i rekkefølgen (samme
  «første treff»-semantikk som `findSubstitute` i `recipeMatching.ts`).
- **Mål-valg:** første alternativ i `toIngredientIds` som er FORSKJELLIG fra kildeingrediensen.
  En regel som bare peker tilbake på seg selv gir ingen anvendelse (ingen no-op-bytte).
- **Ingen tilgjengelighets-krav:** i motsetning til `matchRecipesByPantry` (som krever at
  alternativet er i handlekurven) anvendes en global preferanse ALLTID når den matcher – brukeren
  har bedt om «bytt alltid X → Y».

Kjernen bærer INGEN kilde/confidence og produserer ingen tall – den kartlegger bare id → id.

### 3. Klar visuell og semantisk adskillelse fra kildebelagte substitusjoner

Anvendte globale bytter er BRUKERVALG, ikke kildebelagte påstander, og merkes aldri som sådan.
I visningen skilles de tydelig fra ADR 0124-linjesubstitusjonene («↔ kan byttes med …», eksempel-/
kildemerket): et anvendt globalt bytte vises som «du bytter alltid X → Y» (din preferanse), uten
kilde-/eksempelmerke. De to lagene blandes ikke.

### 4. Skår regnes IKKE om fra globale preferanser (i denne omgang)

Et globalt bytte er en personlig, ukildebelagt tilpasning. Å la det rekalkulere oppskriftens
helse-/miljø-/etikkskår ville presentere et brukervalg som en kildebelagt faktapåstand. Derfor
anvendes globale bytter som en VISNINGS-/handleliste-transformasjon (ingredienslista + cook-modusens
«finn frem»-liste), ikke som en skår-input. Kildebelagt skår-rekalkulering forblir forbeholdt
kildebelagte data (ingredienser, admin-bevis, ADR 0124-substitusjoner). Om vi senere vil vise «slik
ville skåren blitt med dine bytter» kan det legges på som et eksplisitt, tydelig merket lag uten å
endre denne kjernen.

## Konsekvenser

- Rent additivt for domenet: ny ren funksjon + test, ingen endring i eksisterende skjema/persistens.
- Brukeren får full kontroll over sine globale bytteregler på `/konto` (korpus-søk på vanlig navn,
  ingen rå id-er), og reglene slår ut når man ser på en oppskrift eller lager mat.
- De to substitusjons-sporene forblir bevisst adskilt (globalt/personlig/ukildebelagt vs.
  oppskrift/redaksjonelt/kildebelagt), i tråd med ADR 0124.

## Implementasjon (slices – egne PR-er)

1. **Denne PR-en:** ADR + ren `applyGlobalSubstitutions`-kjerne i `packages/domain` + Vitest-test +
   eksport. Additivt og isolert – ingen UI/persistens-endring.
2. Konto-UI (`/konto`): legg inn/fjern globale bytteregler via korpus-søk på vanlig navn (låntaker +
   mål), lagret via det eksisterende `savePreferences`/user_preferences-laget (RLS, per bruker).
3. Anvendelse i oppskriftsvisningen (`RecipeDetail`): vis «du bytter alltid X → Y» per linje, tydelig
   adskilt fra ADR 0124-substitusjonene.
4. Anvendelse i cook-modus (`/oppskrifter/[slug]/cook`): samme bytte anvendt på «finn frem»-lista.

## Alternativer vurdert

- **Ny per-bruker DB-tabell for bytteregler:** unødvendig – `user_preferences.ingredients.substitutions`
  dekker allerede dette (ADR 0045/0048). Forkastet for å unngå duplisert persistens.
- **La globale bytter rekalkulere skår:** presenterer brukervalg som kildebelagt fakta. Forkastet
  (se punkt 4); kan bli et eget, tydelig merket lag senere.
- **Utvide ADR 0124-modellen med et bruker-scope:** blander kildebelagt redaksjonelt innhold med
  personlige valg. Forkastet – de to sporene holdes adskilt.
