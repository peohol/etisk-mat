# Kartlegging + veikart: robust pipeline + produksjonsklart admin (fase A)

> Analyse-leveransen for fase A i `pipeline-admin-vision.md`. Basert på en grundig gjennomgang av
> domene, pipeline, admin/Supabase, web-UI og scoring/dataflyt (2026-06-26). Konklusjon: **mye av den
> ønskede arkitekturen finnes allerede, men er ufullført** – arbeidet er i hovedsak å *fullføre
> deteksjon + apply + admin-flater + UI-gap*, ikke å bygge fra bunnen.

## 1. Hva finnes allerede (sterkt fundament)

**Pipeline (`apps/worker`, `data/pipeline`, ADR 0052–0070):** 10 versjonerte steg (prefilter →
extract → standardize → dedup → canonicalize → acquire-gaps/evidence → score → explain → equip →
review) med full provenans (`ProvenanceRun`), Zod-validering før lagring, «filer som innboks, Supabase
som fasit», mengde-kryssjekk i standardisering (ADR 0101) og reassess ved formelendring (ADR 0068).

**Review-modell (ADR 0102/0103):** `packages/domain/src/reviewIssue.ts` har en GENERALISERT
`ReviewIssue` (18 `kind`-er, `severity` blocker/warning, polymorf subject: candidate/line/ingredient/
step/equipment/evidence, deterministisk id) + `ReviewResolution` (9 `action`-er: `choose_match`,
`enter_data`, `borrow_data`, `set_quantity`, `incorporate_subrecipe`, `edit_steps`, `remove`,
`requeue`, `dismiss`). Resolusjoner lagres i Supabase (`review_resolutions`).

**Implementerte deteksjoner (5):** `optional_ingredient` + recipe-shape, `quantity_in_note`,
`unused_equipment`, `prep_cook_inconsistency`, `missing_welfare`.

**Admin (`apps/web/src/app/admin/**`):** pipeline-oversikt + kandidat-detalj med issue-løsningsformer
(`decideRecipe`/`resolveIssue`/`undo*`), ingrediens-review (godkjenn ny / slå sammen via nedtrekk /
avvis), `recipe_admin_state` (skjul/slett/gjenopprett), ingrediensregister (slett ubrukt). Supabase-
tabeller: `review_resolutions`, `recipe_review_decisions`, `ingredient_review_decisions`,
`recipe_admin_state`. Admin-allowlist via env.

**Domene (`packages/domain`):** rik modell – `countedUnit` (ADR 0099), `densityGramPerMl`
(ADR 0082), `gramPerPiece`, `unspecifiedQuantity` (ADR 0054), `structuredSteps`/`RecipeStep` +
`STEP_PHASES` (ADR 0104), `optional`, `SubstitutionRule` (brukerpreferanse, ikke per oppskrift).

**Web-UI:** strukturerte steg gruppert i Forberedelser/Tilbereding/Servering med utstyr per steg;
kcal-skalering når retten er fullt dekket; ml↔ts↔ss-veksling.

## 2. Hva mangler / er ufullført (mot visjonen)

**Deteksjoner som er DEFINERT men ikke implementert:** `composite_ingredient`,
`missing_kcal_scaling`, `manual_nutrition`, `borrowed_nutrition`, `missing_environment`,
`missing_price`, og `ill_defined_quantity` (delvis), samt admin-override ved
`uncertain_ingredient_match`.

**Apply-laget (`planReviewResolutions`):** effektuering mangler/er delvis for `enter_data`,
`borrow_data`, `incorporate_subrecipe`, `edit_steps`. `set_quantity`/`remove`/`dismiss`/`requeue`
finnes.

**Admin-flater:** ingen «Ny oppskrift fra fritekst»-inngang; ingen audit/provenans for
adminbeslutninger (kun `reviewed_by`/`notes`/tidsstempel, ingen historikk); review-formene mangler
kontekst (viser ikke nåværende mengde/linje) og inline-validering; ingen søk/filter på tvers av køer.

**Ingrediensside (`app/ingredienser/[slug]`):** viser env/dyrevelferd/pris KUN for «publisert
korpus»-ingredienser; live-stien (`getLiveIngredientDetail`) henter bare `health`-bevis. → Egg får
velferd i en oppskrift (syntetisert fra `@etisk-mat/impact`), men ikke på ingredienssiden. Fiks:
aggreger/visning av alle dimensjoner fra evidenslaget uavhengig av korpus-medlemskap, ev. utvid
live-stien til å hente alle dimensjoner.

**Enheter/mengder (UI):** ingen g↔ml-veksling i oppskriftsvisning (kun ml/ts/ss); ingen 60 ml-regel;
ingen delenhets-standardvekter (gram per fedd/skive/båt – `countedUnit` krever eksplisitt
`canonicalQuantity`); ingrediens-`note`/«aside»-massehint blandes (note skalerer ikke).

**Substitusjoner:** ingen per-oppskrift/-ingrediens `IngredientSubstitution`-modell, ingen UI-knapp/
dropdown/cook-mode-integrasjon; kun `SubstitutionRule` i brukerpreferanser.

**Forberedelse/tilbereding + beholdere:** `prep_cook_inconsistency` finnes, men prompt/validering må
strammes; ingen kobling «navngitt beholder i utstyrsliste ↔ steg som bruker den».

## 3. Bør refaktoreres

- `published-recipes.generated.json` bærer utdaterte skår-strenger (vises ikke – re-beregnes live i
  `pipelineRecipeView`); enten regenerer ved sync eller slutt å lagre skårverdier i artefaktet.
- Ingrediens-data-stiene (`live-ingredients.ts` vs `published-ingredient-detail.ts`) bør samles slik
  at alle dimensjoner hentes/vises uavhengig av korpus.

## 4. Foreslått PR-sekvens (faser)

Hver fase = egen PR, små og testbare. ADR der et vesentlig valg tas.

- **Fase 1 – Admin «Ny oppskrift» (vertikal):** admin-skjema (fritekst) → skriv kandidat til
  pipeline-innboksen via **server action + Supabase** (ikke runtime-filskriving), med provenance
  (id, rå tekst, kilde/tittel/URL, tidspunkt, status). ADR for «admin-opprettet kandidat». Tester.
- **Fase 2 – Fullfør review-deteksjoner:** implementer `composite_ingredient`, `ill_defined_quantity`
  (komplett), `missing_environment`, `missing_price`, `missing_kcal_scaling` (rene detektorer +
  tester). Stopper kandidater til review i tråd med akseptansekriteriene.
- **Fase 3 – Fullfør apply-laget:** `enter_data`/`borrow_data`/`incorporate_subrecipe`/`edit_steps` i
  `planReviewResolutions`, med deterministisk krysssjekk for tall-fra-fritekst (parseresultat vs.
  admintekst). Underoppskrift-innfletting → **ny kandidat tilbake i innboks, hele pipelinen på nytt.**
- **Fase 4 – Admin-review UX + audit:** handlingsbare former med kontekst/validering; audit/provenans
  for adminbeslutninger (egen tabell/historikk); angre. ADR for audit-modellen.
- **Fase 5 – Ingrediensside komplett:** vis næring/volum-vekt/pris/miljø/dyrevelferd når kildebelagt,
  uavhengig av korpus; «ikke relevant» vs «mangler» eksplisitt; mangler → review.
- **Fase 6 – Enheter/mengder:** g↔ml-veksling ved tetthet; 60 ml-regel; delenhets-standardvekter
  (kildebelagt/anslag m/provenans) – vurder domeneutvidelse (gram per fedd/skive/båt); note uten
  mengde (flytt til struktur/review). ADR for delenhets-vekter.
- **Fase 7 – Substitusjoner:** `IngredientSubstitution`-modell + UI (knapp/dropdown) + cook-mode +
  oppdatering av næring/miljø/pris/skår/allergener; global preferanse (konto + filter + «hva kan jeg
  lage», localStorage for utloggede). ADR.
- **Fase 8 – kcal-skalering for alle med tilstrekkelig energidata** + full konsistens forberedelser/
  tilbereding/utstyr/cook (navngitte beholdere koblet til steg).

## 5. Prinsipper som styrer alt over

Se `pipeline-admin-vision.md` §«Arkitekturprinsipper» – særlig: ingen runtime-filskriving (Supabase/
server actions), deterministisk validering før persistens, deterministisk krysssjekk av tall fra
fritekst, ingen publiserte faktatall uten kilde/markering, ADR ved vesentlige valg, og tester for
domene/pipeline/admin-actions/repository/UI-hjelpere.
