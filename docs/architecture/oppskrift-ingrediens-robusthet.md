# Robusthet i oppskrifts-/ingrediens-pipelinen – kartlegging og plan

Status: **analyse / forslag** (Fase A). Skrevet som svar på repo-eiers observasjoner og
visjon for en mer robust, mer deterministisk og mer admin-styrbar pipeline. Dette dokumentet
**beslutter ingenting alene** – sentrale arkitekturvalg festes i egne ADR-er (se §8). Ingen
funksjonskode er endret som del av denne analysen.

Mål: ikke små plaster, men en grunnmur der **alle** oppskrifter og ingredienser går gjennom
eksplisitte steg med **handlingsbare** review-punkter, slik at ingenting publiseres med uklare
ingredienser, uspesifiserte mengder, manglende kilder, sammensatte retter som «ingredienser»,
ubegrunnede skårer eller utstyr som ikke brukes.

---

## 1. Metode

Kartleggingen ble gjort som sju parallelle, lese-only dypdykk i koden, hver forankret med
`fil:linje`-referanser:

1. Oppskriftsside-UI (porsjons-/kcal-skalering, notater, enhetsveksling)
2. Ingrediensside-UI (hvilke data som vises)
3. Evidens-/skåringsdataflyt (næring/miljø/velferd/pris)
4. Guidede steg / utstyr / forberedelser↔tilbereding
5. Enheter / tetthet / masse
6. Kandidat-/review-livssyklus (innboks → publisert)
7. ADR-katalog + testlandskap

Funnene under er konklusjonene fra disse, ikke gjetninger.

---

## 2. Arkitektur i dag (det som er verdt å respektere)

- **Statusmaskin for kandidater** (`packages/domain/src/recipeCandidate.ts:14-74`):
  `fetched → prefiltered → extracted → standardized → parsed → deduped → canonicalized →
  evidence_gathered → scored → explained → equipped → reviewed → {published | needs_review}`,
  håndhevet av `canTransitionCandidate` i hvert steg.
- **Fil-håndtrykk (ADR 0053):** `pnpm pipeline start/submit` skriver prompt til
  `data/pipeline/work/<id>/` og leser et JSON-svar via en «echo»-`ModelClient`. KI brukes kun
  til skjønn; tall er deterministiske.
- **«Supabase som fasit, filer som innboks» (ADR 0062/0066/0082):** fil-køen under
  `data/pipeline/` er arbeidsbenk; admins beslutning lagres i Supabase; et **apply**-CLI
  rekonsilierer filene til å matche Supabase (deterministisk, idempotent, dry-runnable).
- **Read-only runtime (ADR 0059/0071):** Vercel-runtime skriver **aldri** `data/pipeline/`.
  Publiserte oppskrifter leses LIVE fra Supabase per forespørsel (ADR 0141–0143); oppskrifts-bundlet er
  pensjonert. Den prod-trygge, synkrone referansedataen (ingrediens-utkast/admin-bevis/reviewable +
  ingrediens-katalogens id-indeks) bor i `apps/web/src/data/pipeline-reference.generated.json`
  (via `apps/web/scripts/sync-pipeline-reference.mjs`). En Node-only filsystem-fallback
  (`apps/web/src/data/pipeline-corpus.ts`) leser oppskrifter fra `data/pipeline/` i dev/CI/tester –
  aldri ved prod-modul-init.
- **Provenance/evidens:** alt kildebelegges via `EvidenceItem` + `SourceMetadata` +
  `AttributeProvenance`; deterministisk krysssjekk finnes alt for mengder
  (`packages/domain/src/quantityCrossCheck.ts`, ADR 0101).

Disse fire prinsippene er rammen alt nytt må passe inn i.

### To strukturelle skiller som forklarer mange symptomer

- **Live DB vs. forespørselstid.** Publiserte oppskrifter leses live fra Supabase per forespørsel
  (ADR 0141–0143); admin-beslutninger (overlegg/godkjenninger) skrives til Supabase og slår inn ved neste
  visning – uten bundle/bygg. Den lille synkrone referansedataen (ingrediens-utkast/admin-bevis) er
  committet i `pipeline-reference.generated.json` og oppdateres med `pnpm sync:reference` ved behov.
- **To atskilte evidens-veier.** Pipeline bruker `EvidenceStorePort`
  (`apps/worker/.../fileStores.ts:379-414`: næring + miljø + velferd, **ingen pris**). Web
  setter sammen evidens **på nytt og uavhengig** (`apps/web/src/lib/recipe-data.ts:515-531`),
  og ingredienssiden bruker en **tredje, smalere** sammensetning. Samme data nås ulikt tre
  steder.

---

## 3. Rotårsaker per observert problem (oppskrifter)

| # | Symptom | Rotårsak (fil:linje) | Foreslått tilnærming |
|---|---------|----------------------|----------------------|
| 1 | Kcal-per-porsjon-skalering mangler for mange oppskrifter | `apps/web/src/lib/recipe-data.ts:537-541`: feltet settes kun hvis (a) det finnes kcal-evidens, (b) **alle** linjer med data har kcal, og (c) **`unresolvedMassLines.length === 0`**. Én uoppløst masselinje (klype salt, `stk` uten standardvekt, `ml` uten tetthet) slår av hele funksjonen – uten forklaring i UI. | Innfør en **degradert/«omtrentlig» kcal-modus**: når noen linjer er uoppløst, skaler på den dekkede massen og merk tydelig «grovt anslag» (forenlig med ADR 0093/0094). Manglende masse → ReviewIssue (`ill_defined_quantity`), ikke stille av-skru. |
| 2 | Beholdere i utstyrslista forklares ikke i stegene | `apps/worker/.../steps.ts:1096-1108` (`deriveRecipeEquipment`) tar en **tekst-blind union** av `step.equipment`; **ingen** sjekk på at en beholder faktisk nevnes i et steg. R8/R11 er kun prompt-instruks (`guidedStepGeneration.ts:81,91-99`). Symptom: `data/pipeline/recipes/recipe-coleslaw.json:49-64` («Liten bolle»/«Sleiv» foreldreløse). | **Deterministisk sjekk** i `recipeStepGeneration.ts:22-59` (ny `superRefine`): hver ikke-triviell beholder i utstyret må forekomme i minst ett ikke-`gather`-stegs `text`. Brudd → halt-to-review (ReviewIssue `unused_equipment`). Triviell-allowlist (kniv/fjøl/panne) unntas. |
| 3 | Inkonsekvent «Forberedelser» vs «Tilbereding» | Splitten settes 100 % av modellen i **standardiseringssteget**, med **null** prompt-instruks og **ingen** klassifikator (`recipe.ts:166,168`; promptene nevner dem ikke). Eneste kind-heuristikk (`packages/scoring/src/guidedSteps.ts:140-152`) brukes ikke her. | Definér regelen eksplisitt (mise en place vs varmebehandling/sammenstilling), legg den i prompten **og** en semideterministisk etter-sjekk (norske nøkkelord: «hakk/skrell/mål opp» i Tilbereding uten varme → flagg). Vurder å la guidede `RecipeStep[]` (som har `kind`) bli den autoritative visningen (se §5). |
| 4 | Grå tilleggstekst skalerer ikke ved porsjonsendring | `RecipeDetail.tsx:457-459`: `line.note` rendres statisk (kun `~X g`-hintet skalerer). Mengdeord i `note` («ca. 2 kopper») er **by design** i dag (`recipe.ts:19-24` dirigerer doseringshint dit) og skaleres aldri. | **Forby mengde/volum/vekt i fritekstnotat** (domene-`refine` + ReviewIssue `quantity_in_note`). Flytt mengde til strukturerte felt der mulig; ellers til review. Lovlige notater: «uten frø», «finhakket». Ulovlige: «ca. 2 kopper», «omtrent 100 g». |
| 5 | Kun ts/ss/ml kan bytte enhet; ikke volum↔vekt | `RecipeDetail.tsx:38-40,427`: UI-toggle er **volum-only** (`canCycle = isVol(baseUnit)`), kjenner ikke tetthet. Tetthet brukes bare **én vei** (ml→g) i `mass.ts:120-137`. **Tre** duplikate konverterings­implementasjoner finnes (se §6). Ingen `<60 ml`-terskel finnes noe sted. | Samle konvertering i **én ren modul** (`packages/domain/units.ts`), utvid `ConversionContext` med `densityGramPerMl`/`gramPerCountedUnit`, tråd tetthet inn i view-modellen, og legg en `availableUnitToggles()`-hjelper som koder reglene (g↔ml ved tetthet; ml↔ts/ss kun `<60 ml`; stk/fedd↔g ved standardvekt). |

---

## 4. Rotårsaker per observert problem (ingredienser)

**Problem 6 – ingredienssiden mangler miljø/velferd/pris selv om data finnes.** To samvirkende
defekter:

- **(a) Ingredienssiden er ikke koblet til miljø/velferd i det hele tatt.**
  `apps/web/src/app/ingredienser/[slug]/page.tsx` viser kun næring, helseskår, «Brukes i»,
  Kilopris og volum/vekt. Den importerer aldri `@etisk-mat/impact`. Scorerne
  `environmentScoreV1`/`welfareScoreV1` (`packages/scoring/src/index.ts:46,48`) og rendererne
  (`packages/ui/src/score-logic.ts:120-125`) finnes alt og er symmetriske med helse. **Lav
  innsats** å koble på en seksjon + en liten loader.
- **(b) Id-navnerom-fragmentering.** Egg-velferd finnes men var tidligere nøklet kun på `ing-egg`
  (eksempel-id) og havnet bare i `exampleSourcedEvidenceByIngredientId`, ikke i
  `pipelineWelfareEvidenceByIngredientId` (som var **meieri-only**: melk/smør/gulost). Oppskriftene
  bruker `ing-mvt-egg`. Resultat: egg fikk velferd verken i oppskrift eller på ingrediensside – kun
  en gulv-skår (1/100, confidence 0). **DELVIS LØST:** `buildHenWelfareEvidence(ingredientId)` binder
  nå egg-velferd til riktig `subjectId`, og korpus-id-en `ing-mvt-egg` mates inn i
  `pipelineWelfareEvidenceByIngredientId`. Egg får nå reell verpehøne-velferd (62/100). Samme
  id-navnerom-mønster gjenstår for laks (`ing-oppdrettslaks` vs. korpus-id).

**Premiss-korreksjon (viktig):** I «amerikanske pannekaker» drives velferdsskåren (48,1)
**utelukkende av melka** i røren (`ev-animalia-cattle-ing-mvt-melk-wq_*`). Egget bidrar bare med
miljø. «Dyra ser ut til å ha hatt det dårlig» er altså **oppskriftsnivå-velferd fra melk**, ikke
eggets egen velferd.

**Pris for egg** er et **rent datahull**: ingen `ing-mvt-egg`-rad i det committede
Kassalapp-snapshotet (`packages/public-data/src/kassalapp/fixtures/kassalapp-price-selection.json`,
29  id-er). Selv om siden *er* koblet til pris, finnes det ikke noe egg-pristall.

**Tilnærming:** (1) koble ingredienssiden til miljø/velferd/pris-evidens via en ny loader
(parallell til `published-ingredient-detail.ts`) + nye seksjoner; (2) **rekonsiler
id-navnerommet** (re-nøkle `ing-egg`/`ing-oppdrettslaks`-evidens til korpus-id-ene, eller ta dem
inn i pipeline-mapene); (3) der data faktisk mangler (egg-pris, ikke-dekket miljø) → **ReviewIssue**
(`missing_price`/`missing_environment`/`missing_welfare`), ikke stille fravær.

---

## 5. Tverrgående funn (det som bør refaktoreres)

1. **Tre duplikate konverterings­implementasjoner.** `displayToCanonical` (domene-validering,
   `units.ts:54-77`), `mass.ts` (skåring, ml→g + stk→g), og `VOL_FACTOR`/`displayedLineQuantity`
   (UI, `RecipeDetail.tsx:38-58`). Disse må smelte sammen til **én ren, klient-trygg modul** i
   `packages/domain` for at UI og beregning ikke skal divergere (akseptansekrav §14 i visjonen).

2. **Guidede steg vs. viste steg er frakoblet.** Utstyrssteget produserer strukturerte
   `RecipeStep[]` (med `kind`, `equipment`, `ingredientRefs`) som lagres som **eget artefakt**;
   men oppskriftssiden viser fortsatt `preparationSteps`/`cookingSteps` fra **standardiserings­steget**.
   Beholderforklaringene (R11) havner derfor ikke nødvendigvis i det brukeren ser. Beslutning
   trengs: la `RecipeStep[]` bli den autoritative visningen (løser problem 2+3 strukturelt), eller
   valider de to fritekst-listene deterministisk.

3. **Id-navnerom-fragmentering** (`ing-egg` vs `ing-mvt-egg`, `ing-oppdrettslaks`). Rammer
   velferd/miljø-dekning. Bør rekonsileres én gang, med en migreringsplan for evidens-id-er.

4. **Ingen «seeded» front-dør.** Eneste vei inn i pipelinen er en innboks-fil med
   `rawSourceContent` (`pipelineCli.ts:77-85`) som LLM-ekstraheres. Det finnes **ingen** måte å
   mate inn en ferdig strukturert `Recipe` eller å re-kø en korrigert/sammensatt oppskrift som ny
   kandidat fra start (bekreftet: ingenting transisjonerer *inn i* `fetched` annet enn
   `discovered → fetched`). Dette er gapet «Ny oppskrift» og innfletting av underoppskrift må fylle.

5. **`gramPerPiece` er hel-vare-vekt** (`ingredient.ts:65-69`); ingen vekt per delenhet
   (fedd/skive/båt) finnes, og `countedUnit` er fritekst uten kontrollert vokabular. Matvaretabellen
   *har* fedd/skive/båt-porsjoner, men de filtreres bort (`mapFood.ts:406-420`) – de kan
   gjenbrukes til et kildebelagt `gramPerCountedUnit` med `AttributeProvenance`.

---

## 6. Foreslått generalisert review-modell

I dag finnes **tre** admin-overlay som alle deler form (Supabase-tabell med `id uuid pk` + en
`text`-forretningsnøkkel uten FK + enum-beslutning + `reviewedBy?`/`notes?` + tidsstempler +
RLS-uten-policy, rekonsilert av et idempotent CLI): `IngredientReviewDecision` (3-veis,
konsumeres ved apply), `RecipeReviewDecision` (2-veis, beholdes), `RecipeAdminState` (skjul/slett).
Disse er **godkjenn/forkast**-aktige; visjonen krever review som også **korrigerer data**.

**Forslag – to nye domenemodeller (Zod), generalisering av de tre presedensene:**

- **`ReviewIssue`** (pipeline-oppdaget, tilnærmet uforanderlig):
  - `id`, `kind` (enum, se under), `severity: "blocker" | "warning"`,
  - `subjectType: "recipe_candidate" | "ingredient" | "recipe_line" | "step" | "equipment" | "evidence"`
    + valgfrie pekere (`candidateId?`, `recipeId?`, `ingredientId?`, `linePosition?`, `stepOrder?`,
    `equipmentName?`, `evidenceId?`, `provenanceRunId?`),
  - `explanation` (norsk: hvorfor det stoppet), `agentSuggestion?`, `context?` (jsonb-snapshot),
  - `status: "open" | "resolved" | "dismissed"`, `detectedAt`.
- **`ReviewResolution`** (admin-beslutning, append-/upsert-bar, angre­bar, audit):
  - `id`, `issueRef` (forretningsnøkkel), `action` (kind-avhengig enum: `choose_match`,
    `enter_data`, `set_quantity`, `incorporate_subrecipe`, `remove`, `requeue`, `dismiss`, …),
    `freeText?`, `structuredPayload?` (jsonb), `reviewedBy?`, `notes?`, `createdAt`, `updatedAt`.

`kind`-vokabular (dekker visjonens §16): `uncertain_ingredient_match`, `missing_nutrition`,
`manual_nutrition`, `missing_micronutrients`, `borrowed_nutrition`, `composite_ingredient`,
`ill_defined_quantity`, `optional_ingredient`, `quantity_in_note`, `missing_environment`,
`missing_welfare`, `missing_price`, `unused_equipment`, `prep_cook_inconsistency`,
`missing_kcal_scaling`.

**Apply-stien** (samme mønster som i dag): et nytt CLI rekonsilierer `ReviewResolution` →
fil-køen. Små korreksjoner anvendes deterministisk; **store semantiske endringer (innfletting av
underoppskrift) lager en NY seeded kandidat** og kjører hele pipelinen på nytt (visjonens §18).

To-tabell-formen (uforanderlig issue + resolusjons-logg) velges fremfor dagens upsert-én-rad
nettopp for **audit + angre**, som visjonen krever.

---

## 7. Hva som allerede finnes vs. mangler (oppsummert)

**Finnes:** statusmaskin, fil-håndtrykk, deterministisk skåring/masse/gate, tre review-overlay i
Supabase, apply-CLI-mønster, admin-auth (e-post-allowlist), ingrediensside (næring/pris),
oppskriftsside (porsjons-/kcal-skalering), committet evidens for næring/miljø/velferd/pris,
`quantityCrossCheck` (ADR 0101), `AttributeProvenance`.

**Mangler:** handlingsbar review (korrigering, ikke bare ja/nei), generalisert ReviewIssue,
seeded admin-intake («Ny oppskrift» + re-kø av sammensatt rett), deterministiske sjekker
(beholder-bruk, mengde-i-note, optional, sammensatt ingrediens, manglende miljø/velferd/pris),
manuell næringsinnlegging m/ krysssjekk, lånt næringsdata, utvidet enhetskonvertering +
`gramPerCountedUnit`, miljø/velferd/pris på ingrediensside, substitusjonsmodell +
bruker­preferanser, kcal-degradert modus, prep/tilb-konsistens.

---

## 8. ADR-er som må skrives (nye sentrale valg)

Ingen eksisterende ADR dekker disse (verifisert mot `docs/adr/`); foreslåtte numre er neste
ledige (0102+). ADR 0045 dekker *bruker*-preferanser/pantry, ikke en substitusjonsmodell;
0006/0060/0099 dekker dagens enheter men ikke utvidet konverterings­matrise.

1. Generalisert review-issue-/resolution-modell (§6).
2. Seeded admin-intake («Ny oppskrift» + re-kø som ny kandidat).
3. Sammensatt ingrediens / underoppskrift: deteksjon + innfletting.
4. Forby `optional` og mengde-i-note i publiserte oppskrifter (review-blocker).
5. Manuell næringsinnlegging via fritekst + deterministisk krysssjekk (utvider 0101).
6. Lånt/analog næringsdata med eksplisitt provenance + lavere confidence.
7. Substitusjonsmodell (`IngredientSubstitution`) + bruker­preferanser.
8. Utvidet enhetskonvertering + `gramPerCountedUnit` + kontrollert delenhets-vokabular.
9. Ingrediensside: visning av miljø/velferd/pris + id-navnerom-rekonsilering.
10. Kcal-skalering: degradert «omtrentlig» modus + dekningsmerking.

(Enhetsutvidelse kan evt. dekkes som tillegg til 0099 i stedet for egen ADR – avgjøres ved skriving.)

---

## 9. Foreslått implementeringssekvens (faser/PR-er)

Hver PR skal være liten, testbar, med tester + `lint`/`typecheck`/`test` grønt. Rekkefølgen
følger repo-eiers C/D-skisse, justert for funnene over.

**Fase 0 – Fundament (domene + lagring), ingen UI-funksjon ennå**
- 0a: ADR-er for review-modell + seeded intake (docs).
- 0b: `ReviewIssue` + `ReviewResolution` domeneskjema (Zod) + invariant-tester.
- 0c: Supabase-migrasjon (`review_issues`, `review_resolutions`, RLS server-only) + repository
  (+ in-memory fake + `.pg.test.ts`).

**Fase 1 – Admin «Ny oppskrift» (seeded intake)** *(første brukerverdi-vertikal)*
- 1a: «admin manual_entry»-`SourceRecord` så kildepolicy-gaten godtar admin-innlegg.
- 1b: Supabase `recipe_intake`-tabell + repo; `/admin/ny-oppskrift`-skjema (fritekst + valgfri
  tittel/URL/notat) → server action skriver intake-rad. Tester.
- 1c: CLI `pnpm pipeline intake-admin` leser ventende intake-rader og oppretter innboks/kandidat
  (rå admintekst som `rawSourceContent`; gjenbruker eksisterende ekstraksjon). Tester. (Dette er
  broen rundt read-only-runtime; samme mønster som apply-reviews.)

**Fase 2 – Deterministiske pipeline-sjekker som genererer ReviewIssues**
- 2a: sammensatt ingrediens (KI-flagg i kanonisering) → `composite_ingredient`.
- 2b: dårlig definert mengde (`unspecifiedQuantity`/uoppløselig masse) → `ill_defined_quantity`.
- 2c: mengde-i-note (deterministisk regex) → `quantity_in_note` + domene-`refine`.
- 2d: `optional` som publiserings-blocker → `optional_ingredient`.
- 2e: beholder/utstyr ikke brukt i steg (`recipeStepGeneration` superRefine + halt) → `unused_equipment`.
- 2f: manglende miljø/velferd(der relevant)/pris (dekningssjekk) → `missing_*`.

**Fase 3 – Handlingsbar admin-review-flate**
- Utvid `/admin/pipeline/[candidateId]` + ingrediens-review til å vise ReviewIssues med
  forklaring, kontekst, agent-forslag, fritekstfelt, strukturerte valg, lagre til Supabase, audit,
  angre, og «send korrigert kandidat tilbake til pipeline».

**Fase 4+ – Trinnvis (visjonens D)**
- Manuell næringsdata via fritekst + deterministisk krysssjekk (ny `nutritionCrossCheck`,
  speiler `quantityCrossCheck`). → mikronæring (avkrysning) → lånt/analog næringsdata.
- Bedre ingrediensmatching: admin velger blant Matvaretabellen-kandidater (nedtrekk).
- Utvidet enhetskonvertering: samle de tre impl. i `units.ts`; `gramPerCountedUnit` + vokabular;
  tråd tetthet inn i view-modell; g↔ml, `<60 ml`-regel, stk/fedd↔g.
- Ingrediensside: miljø/velferd/pris + id-rekonsilering.
- Substitusjoner: `IngredientSubstitution`-modell + oppskriftsside-UI + reberegning → globale
  bruker­preferanser (konto + localStorage), koblet til «Filtrer og sorter» og «Hva kan jeg lage?».
- Prep/tilb-konsistens: la guidede `RecipeStep[]` bli autoritativ visning, eller valider splitten.
- Kcal-degradert modus for alle oppskrifter med tilstrekkelig energidata.

---

## 10. Åpne beslutninger til repo-eier (ekte veivalg)

1. **Visning av steg:** Skal de strukturerte `RecipeStep[]` (med `kind`/beholder/ingrediensref)
   bli den autoritative visningen på oppskriftssiden (løser problem 2+3 ved roten), eller skal vi
   beholde `preparationSteps`/`cookingSteps` og bare validere dem? *Anbefaling: gå mot
   `RecipeStep[]` som autoritativ.*
2. **Delenheter:** `gramPerCountedUnit` på `Ingredient` (gjenbruk Matvaretabellen-porsjoner) vs.
   eget kildebelagt register. *Anbefaling: felt på `Ingredient` først; register senere hvis nødvendig.*
3. **`optional` i publiserte oppskrifter:** fases helt ut / forbys som blocker. Visjonen sier
   forbys. *Anbefaling: blocker → review, der admin må sette tydelig mengde eller fjerne linjen.*
4. **Lagring av publisert korpus:** beholde byggetid-bunting (dagens) for disse fiksene, eller
   flytte til Supabase-som-fasit på forespørselstid (større pivot, diskutert tidligere). *Anbefaling:
   behold byggetid for Fase 0–3; vurder pivot separat – det er ikke blokkerende for disse problemene.*
5. **Review-modell:** to tabeller (issue + resolusjon, audit/angre) vs. én upsert-rad (enklere).
   *Anbefaling: to tabeller, fordi visjonen krever audit + angre.*

---

## 11. Akseptansekriterier (fra visjonen, knyttet til faser)

- Ingen publisert oppskrift med udefinert mengde, `optional: true`, mengde-i-note, eller
  sammensatt rett som ingrediens → stoppes til review (Fase 2).
- Alle ingredienser i steg finnes i ingredienslista; alt ikke-trivielt utstyr brukes/forklares
  i stegene (Fase 2e + §5.2).
- Ingrediensside viser næring/volum-vekt/pris/miljø/velferd når kildebelagte data finnes;
  manglende data er **eksplisitt** (Fase 4 + §4).
- Manuelt innlagte tall har kilde og kryssjekkes deterministisk; lånte data merkes som lånt
  (Fase 4).
- Tetthet → g↔ml; volum `<60 ml` → ts/ss; standardvekt → stk/g; delenheter bruker ikke
  hel-vare-vekt (Fase 4 + §5.1/§5.5).
- Admin kan legge inn ny oppskrift i fritekst, se konkrete review-issues, gi korrigerende input,
  få beslutninger lagret i Supabase med audit, angre, og sende korrigerte kandidater tilbake
  (Fase 1 + 3).
- Nye tester for: domeneskjema/invariants, review-issue-generering, mengde-/notatvalidering,
  enhetskonvertering, admin-actions/repository, kcal-visning, ingrediensside-visning.

---

## 12. Arbeidsform (gjelder all videre implementering)

- Ikke slett funksjonalitet uten begrunnelse; ikke bryt publiserte oppskrifter uten
  migreringsplan; ingen store skjemaendringer uten migrasjon + tester.
- Ingen hardkoding for egg/pico de gallo/hvitløksfedd – eksemplene driver **generelle**
  mekanismer.
- Ved tvil mellom to arkitekturvalg: dokumentér alternativene, velg det som passer eksisterende
  ADR-er, skriv ADR.
- Kjør `pnpm lint`/`typecheck`/`test` (+ `next build` ved web-endringer) før avslutning og
  rapportér hva som ble kjørt.
