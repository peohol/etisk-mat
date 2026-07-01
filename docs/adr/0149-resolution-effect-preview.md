# ADR 0149 – Forhåndsvisning av review-resolusjoners effekt før lagring

- **Status:** Vedtatt
- **Dato:** 2026-07-01
- **Kontekst:** ADR 0072-arven (handlingsflate for `needs_review`), ADR 0102/0103 (generalisert
  review-modell), ADR 0113/0117/0120/0121/0148 (apply-handlingene), ADR 0143 (live DB-lesing).

## Problem

På `/admin/pipeline/[candidateId]` lagrer admin i dag en review-resolusjon (`set_quantity`, `remove`,
`enter_data`, `choose_match`, `link_subrecipe`, `edit_steps`, …) eller godkjenner/overstyrer **i blinde**:
det finnes ingen forhåndsvisning av hva oppskriften eller skårene faktisk blir etter at beslutningen tas
i bruk. Visjonen (`pipeline-admin-vision.md`) krever eksplisitt at korrigeringer «valideres/forhåndsvises
før publisering». Uten forhåndsvisning må admin gjette effekten (blir helseskåren bedre eller verre av å
sette solsikkeolje til 30 ml?) og oppdage resultatet først etter neste pipeline-kjøring.

## Beslutning

### 1. Løft den rene apply-planleggeren til `@etisk-mat/domain` (én sannhet)

Logikken som regner ut hva en resolusjon gjør med oppskriften bodde i workeren
(`apps/worker/src/pipeline/planReviewResolutions.ts`). Den var allerede en **ren, I/O-fri funksjon**
(`planReviewResolutions(recipe, issues, resolutions, now)` → korrigert oppskrift + evidens/innsendinger å
skrive). Web-forhåndsvisningen trenger nøyaktig samme transformasjon. For å unngå to implementasjoner som
kan divergere, flyttes den rene kjernen til `@etisk-mat/domain`
(`packages/domain/src/reviewResolutionPlan.ts`, eksportert fra domenets barrel). Både worker-apply
(`applyReviewIssuesCli`) og web-preview importerer nå **samme** funksjon. Ingen atferdsendring – ren
flytting med uendret logikk og uendrede tester (flyttet til `reviewResolutionPlan.test.ts`).

Kjernen avhenger kun av domenet selv (units/enteredEvidence/common + domeneskjemaene), så flyttingen er
sirkulær-fri og trekker ikke inn `@etisk-mat/scoring`. Selve re-skåringen gjøres av kalleren over den
resulterende oppskriften – akkurat som `recipe-data.ts` allerede gjør for visning.

### 2. Deterministisk effekt-preview i web (ingen persistens)

Ny ren kjerne `buildResolutionPreview` (`apps/web/src/data/review-preview.ts`) tar oppskriften, ett
`ReviewIssue` og en foreslått `ReviewResolution` og returnerer en serialiserbar **før/etter-diff**:

- **Oppskriftsdiff:** endrede ingredienslinjer (mengde/enhet/match/kobling), fjernet/lagt til utstyr og om
  fremgangsmåten skrives om – utledet ved å sammenligne `recipe` mot `plan.recipe` fra
  `planReviewResolutions`.
- **Skårdiff:** før/etter-skår per dimensjon, beregnet med **samme** `pipelineRecipeView` som
  visningen bruker (deterministisk, prinsipp 9 – aldri LLM-tall). For recipe-muterende handlinger
  (`set_quantity`/`remove`/`choose_match`/`edit_steps`) re-skåres `plan.recipe`. For `enter_data` injiseres
  det planlagte, kildebelagte beviset (`plan.evidenceToWrite`) i skåringen via et nytt, additivt
  `extraEvidenceByIngredientId`-argument på `pipelineRecipeView`, så et fylt datahull vises som en faktisk
  skårendring.
- **Utfall:** planleggerens `applied`/`reason`/`warning`/`requeue` vises ordrett, så admin ser om
  beslutningen faktisk ville tatt (f.eks. ugyldig mengde → «hoppes over med grunn»).

Forhåndsvisningen **persisterer ingenting** – den kjører kun beregningen. `borrow_data`,
`incorporate_subrecipe` og `link_subrecipe` (som krever oppslag/stores utenfor request-konteksten) viser
oppskriftsdiffen + et ærlig forbehold om at skårene beregnes på nytt ved neste pipeline-kjøring, uten å
late som en skårdiff er nøyaktig.

### 3. UI: «Forhåndsvis effekt» + eksplisitt publiserings-preview

- `ReviewIssueForm` blir en klient-komponent med en «Forhåndsvis effekt»-knapp (`useActionState` mot en ny
  server-action `previewIssueResolution`) ved siden av «Lagre beslutning». Forhåndsvisningen bruker de
  SAMME skjemafeltene som lagringen (delt, ren `parseResolutionForm`), så det admin ser er det admin lagrer.
- «Din vurdering» gjør eksplisitt hva som FAKTISK publiseres ved godkjenning/overstyring: samme oppskrift
  og skårer som allerede vises på siden.

## Konsekvenser

- Én implementasjon av apply-transformasjonen deles av worker og web (ingen divergens).
- Admin ser deterministisk før/etter-effekt før noe lagres; feilaktige resolusjoner (ugyldig mengde,
  «match» til samme ingrediens) avsløres før lagring.
- `pipelineRecipeView` får et additivt, bakoverkompatibelt `extraEvidenceByIngredientId`-argument (default
  tomt kart – ingen eksisterende kaller påvirkes).
- Ingen formelendring, ingen migrasjon, ingen ny persistens.
</content>
</invoke>
