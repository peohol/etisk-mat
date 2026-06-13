# ADR 0064: Utstyrssteget i oppskriftspipelinen

- Status: Akseptert
- Dato: 2026-06-13
- Relatert: ADR 0052 (pipelinen, steg 13), ADR 0026 (RecipeStep), ADR 0027 (veiledet steg-generering),
  ADR 0063 (forklaring), ADR 0022 (publiseringsgaten)

## Kontekst

Etter forklaring (ADR 0063) står kandidaten i `explained`. Neste steg i vurderingshalvdelen er
utstyr (`explained → equipped`): retten skal få en komplett utstyrsliste og omskrevne, strukturerte
trinn for den veiledede matlagingsmodusen. Byggeklossene fantes fra før – `RecipeStep`-skjemaet
(ADR 0026), den versjonerte prompten `guided-step-generation@0.3.0` med beholder-reglene R1–R10
(ADR 0027/0052), og run-typen `guided_step_generation` – men de var ikke koblet inn i pipelinen.

## Beslutning

### 1. KI-steg via fil-håndtrykket

I motsetning til bevis/skåring (deterministisk kode) krever utstyrsutledning skjønn: hvilket utstyr
og hvor mange mellomlagringsbeholdere, hvordan mise en place grupperes, og hvordan trinnene skrives
om til å referere utstyret. Derfor kjøres steget som de andre KI-stegene (ekstraksjon/standardisering/
kanonisering/forklaring): CLI-en skriver `equip.prompt.md`, Routinen svarer med KUN JSON i
`equip.response.json`, og `submit --step equip` mater svaret gjennom `generateGuidedSteps` via
ekko-`ModelClient` – samme validering, låser og `ProvenanceRun` (`guided_step_generation`) som med en
direkte API-klient. Dette er i tråd med ADR 0052 steg 10: deterministisk kode er en sterkere garanti
KUN når ingen vurdering trengs; her trengs vurdering.

### 2. Validert konvolutt bundet til oppskriften

Nytt domeneskjema `RecipeStepGenerationResult` (steg + `confidence` + `status`) håndhever
konvolutt-reglene på validering, ikke bare i prompten:

- `status` er en agent-vurdering og kan ALDRI være `published` (settes til `needs_review`).
- Stegenes `order` skal være 0-basert og fortløpende (en permutasjon av 0..n-1) – fanger duplikater
  og hull.
- Det MÅ finnes minst ett `gather_equipment`-steg (en komplett utstyrsliste er hele poenget, R8).
- `recipeStepGenerationSchemaFor(antallIngredienslinjer)` binder hver
  `ingredientRefs[].recipeIngredientPosition` til en gyldig linje (0..n-1), slik at et steg aldri
  refererer en ingrediens som ikke finnes (samme mønster som `explanationSchemaFor`).

### 3. Deterministisk utstyrsliste på oppskriften

Selve utstyrslista (`recipe.equipment`) utledes DETERMINISTISK som unionen av `equipment` over ALLE
de genererte stegene (rekkefølge bevart, deduplisert) – ikke av modellen direkte. Slik fanges også
beholdere som bare nevnes i et forberedelsessteg, og oppskriftsutkastet (arbeidskopi + `recipes/`)
bærer utstyret videre. De strukturerte stegene lagres i `data/pipeline/steps/<kandidat>.json`.

### 4. Lagring og robusthet

`equip.prompt.md` skrives ved forklarings-suksess og (re)genereres ved første `equip`-submit hvis
svar-filen mangler (samme robusthet som kanonisering/forklaring – dekker kandidater som ble
`explained` før steget fantes, slik lasagnen var).

## Konsekvenser

- Lasagne-kandidaten er nå `equipped`: 22 strukturerte steg (mise en place → utstyr → forberedelser →
  tilbereding) og en utledet utstyrsliste på 17 enheter, inkludert mellomlagringsbeholdere fra
  beholder-reglene (bolle til brunet middagsdeig, egne små skåler til hvitløk og revet ost m.m.).
  `confidence` 0.55 – ærlig om at gulrotens tilsetningstidspunkt og enkelte beholdervalg er tolket.
- Neste og siste steg i vurderingshalvdelen: skeptiker + deterministisk publiseringsgate
  (`equipped → reviewed → published/needs_review`).
