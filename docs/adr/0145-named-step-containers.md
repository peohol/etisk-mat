# ADR 0145: Navngitte mellomlagringsbeholdere koblet til steg (domene-primitiv)

- Status: Akseptert
- Dato: 2026-07-01
- Relaterte: ADR 0026 (RecipeStep-modellen), ADR 0104 (RecipeStep autoritativ stegvisning), ADR 0052
  (oppskrifts-agent-pipeline, beholder-reglene R1–R11), ADR 0064 (utstyrssteg), ADR 0102/0103
  (deterministiske review-issues). `docs/product/guided-cooking-mode.md`. CLAUDE.md-prinsipp 3
  (Zod-validering).

> Endret 29.12.2026: beholderne vises ikke lenger under steget, bare når teksten nevner dem, se
> [ADR 20261229-st09](20261229-st09-fremgangsmate-utstyr-og-ingredienslinjer-etter-praktisk-nytt.md).

## Kontekst

Siste punkt i Fase 8 (`TODO.md`) er «full konsistens forberedelser/tilbereding/utstyr/cook
(navngitte beholdere koblet til steg)». Den veiledede matlagingsmodusen bygger på mise en place: et
forberedelsessteg klargjør en ingrediens og legger den i en **navngitt mellomlagringsbeholder**
(«Hakk løken og ha den i løkbollen»), og et senere tilberedingssteg **henter fra samme beholder**
(«tilsett innholdet i løkbollen»). Agent-prompten (`guided-step-generation`, ADR 0052 R1–R11) koder
allerede dette inn – men KUN som fri tekst i stegets `text`.

Problemet: ingenting **kobler** maskinlesbart beholderen et forberedelsessteg fyller til beholderen et
tilberedingssteg tømmer. Dermed kan de fire seksjonene (Ingredienser/Utstyr/Forberedelser/Tilbereding)
motsi hverandre uten at noe fanger det: et tilberedingssteg kan referere en «krydderskål» som aldri ble
fylt, to steg kan bruke ulike navn for samme beholder, eller en fylt beholder kan bli stående ubrukt.
Vi har allerede søster-deteksjoner for «oppført, men ikke brukt» (`unused_equipment`,
`unused_ingredient`) og fase-rekkefølge (`prep_cook_inconsistency`), men ingen for beholder-koblingen.

## Beslutning

Innfør beholder-koblingen som et **additivt domene-primitiv** på `RecipeStep`, med en ren,
deterministisk konsistenssjekk – i tråd med repoets slice-disiplin (Slice 1 = datakontrakt + ren
kjerne + test, ingen DB/UI/agent ennå).

1. **`RecipeStepContainer`** (`packages/domain`): `{ id, label }`. `id` er stabil innenfor ETT stegsett
   (én oppskrift), på linje med `recipeIngredientPosition`. `label` (norsk bokmål) defineres ÉN gang –
   der beholderen innføres – så visningen aldri kan vise to ulike navn for samme beholder.

2. To additive, valgfrie felter på `RecipeStep`:
   - `introducesContainers: RecipeStepContainer[]` – beholderne steget FYLLER (mise en place).
   - `usesContainerIds: Id[]` – beholder-id-ene steget HENTER FRA (tilbereding).
   Begge defaulter til `[]`, så alle eksisterende steg er fortsatt gyldige.

3. **`checkStepContainerConsistency(steps)`** (ren funksjon, `packages/domain`) returnerer strukturelle
   funn i `order`-rekkefølge:
   - `unknown_container` – henter fra en beholder som aldri innføres.
   - `used_before_introduced` – henter fra en beholder som først innføres senere (eller i samme steg).
   - `duplicate_introduction` – samme beholder-`id` innføres av to steg.
   - `unused_container` – innført, men aldri hentet fra.
   Funksjonen bedømmer bare STRUKTUREN (id-koblingen), ikke fritekst-formuleringen.

## Konsekvenser

- Datakontrakten for «navngitte beholdere koblet til steg» finnes nå, og konsistensen KAN sjekkes
  deterministisk – uten KI eller nettverk. Ren og testet.
- Additivt: eldre oppskrifter (uten beholder-felter) og den deterministiske `buildGuidedSteps`
  (som ikke kan gjette beholder-tilhørighet) er upåvirket – ingen funn når feltene er tomme.
- Oppfølging (egne slices, notert i `TODO.md`): (a) **gjort i Slice 2** – funnene løftes til en
  `container_inconsistency`-review-issue (`detectContainerInconsistencyReviewIssues`, `recipe_step`-warning,
  rettes via `edit_steps`), wiret inn i pipeline-review-steget; (b) **gjort i Slice 3** – agent-prompten
  `guided-step-generation` (bumpet til `@0.5.0`) instruerer nå agenten om å emittere de strukturerte
  beholder-feltene (`introducesContainers`/`usesContainerIds`, ny regel R12), ikke bare skrive beholderen
  inn i trinnteksten (R11); output validerer mot `RecipeStep` som allerede bærer feltene; (c) **gjort i
  Slice 4** – cook-UI-et tar beholderne inn i «Finn frem utstyret»-sjekklista (uten å duplisere det
  agenten alt førte opp) og viser «Ha klart i …»/«Hent fra …» per steg (rene hjelpere i
  `apps/web/src/lib/step-containers.ts`); (d) **allerede dekket** – beholder-feltene rir med i den
  eksisterende `structured_steps`-jsonb-en (ADR 0136) og round-tripper gjennom `RecipeStep.parse` uten
  migrasjon (verifisert i `recipeRow.test.ts`). **ADR 0145-kjeden er nå komplett ende-til-ende, og
  Fase 8s siste punkt er ferdig.**
