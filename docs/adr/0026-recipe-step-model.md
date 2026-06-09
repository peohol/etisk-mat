# ADR 0026: Strukturert `RecipeStep`-modell for veiledet matlagingsmodus

- Status: Akseptert
- Dato: 2026-06-09

## Kontekst

`Recipe.steps` er i dag fri tekst (`string[]`). Repo-eier ønsker en **veiledet matlagingsmodus**
(«presentasjonsmodus»): brukeren trykker «play» og får ett steg om gangen, med mise en place (klargjør
alt først), utstyrsliste og **flere parallelle timere**. Se `docs/product/guided-cooking-mode.md`.

Fri tekst kan ikke drive en slik opplevelse: vi trenger maskinlesbare steg for å gruppere klargjøring,
liste utstyr, knytte mengder for skalering, og kjøre timere. Modellen bør komme **tidlig**, før vi får
mye fritekst-innhold som må migreres.

## Beslutning

Innfør et eksplisitt, versjonerbart `RecipeStep`-domeneskjema i `packages/domain` (Zod, som alt annet).
Denne ADR-en dekker KUN datakontrakten – ikke persistens, ikke agent-generering, ikke UI (egne, senere
faser).

Felter (se `recipeStep.ts` for fasit):

- `id`, `order` (0-basert sekvens).
- `kind`: kontrollert vokabular (`preheat`, `gather_ingredients`, `gather_equipment`, `prep`, `measure`,
  `combine`, `cook`, `bake`, `wait`, `rest`, `serve`, `note`). Styrer gruppering (mise en place først) og
  visning.
- `text`: brukerrettet instruksjon på norsk bokmål – **alltid påkrevd**, fallback for visning.
- `ingredientRefs`: referanser til oppskriftens **ingredienslinjer** (`recipeIngredientPosition`, 0-basert),
  ikke til `ingredientId`. `Recipe.ingredients` er ordnet og DB-nøkkelen er `(recipe_id, position)`, så samme
  ingrediens kan forekomme på flere linjer (olje til steking vs. dressing); et steg må vite nøyaktig hvilken
  linje for å skalere/vise riktig mengde. Valgfri mengde (for oppmåling/veiing) + notat; mengde + enhet
  oppgis sammen eller ikke i det hele tatt (`refine`).
- `equipment`: utstyr steget krever (inkl. mellomlagringsbeholdere).
- `timer`: valgfri `{ durationSeconds, label, optional }`. Flere steg kan ha timer; UI kjører dem parallelt.
- `dependsOn`: valgfrie steg-`id`-er steget forutsetter (liten avhengighetsgraf → kan fylle «dødtid» under
  lange timere senere).
- `sensoryCue`: valgfritt sensorisk signal («til løken er blank») i stedet for/i tillegg til tid.

## Bevisst utelatt i denne fasen

- **Ingen kobling til `Recipe`.** Vi knytter ikke `RecipeStep[]` til `Recipe` ennå (unngår samtidig
  persistens-/mapping-endring). Den fulle oppskriften skal kunne **utledes** fra de strukturerte stegene
  når koblingen kommer; derfor er `text` alltid påkrevd.
- **Ingen DB-migrasjon / repository.** Persistens kommer i en senere fase.
- **Ingen agent-generering.** Stegene skal etter hvert produseres av oppskrifts-agentene som validert JSON
  med `confidence` og `ProvenanceRun` (ADR 0004), og gå gjennom `draft`/`needs_review`/`published`.
- **Ingen UI.** Presentasjonsmodus (parallelle timere, avkryssing, skjerm-våken, TTS) er en egen fase.

## Konsekvenser

- Vi har nå en stabil, testet kontrakt å bygge agent-generering, persistens og UI på – i den rekkefølgen.
- `order`-unikhet/-tetthet og konsistens mellom `ingredientRefs` og oppskriftens faktiske ingredienser
  håndheves på **oppskriftsnivå** når koblingen innføres, ikke på enkeltsteget.
- Endringer i stegmodellen er en domeneendring og skal skje her, ikke ad hoc i appene.

## Alternativer vurdert

- **Beholde fri tekst og parse i UI:** forkastet – skjør, ikke maskinlesbart, kan ikke drive timere/mise
  en place pålitelig.
- **Legge steg direkte på `Recipe` nå:** utsatt – ville tvunget samtidig DB-/mapping-endring; vi vil ha en
  ren, isolert kontrakt først.
