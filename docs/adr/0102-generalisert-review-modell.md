# ADR 0102: Generalisert review-modell – `ReviewIssue` (fil) + `ReviewResolution` (Supabase)

Status: akseptert
Dato: 2026-06-25

> Generaliserer de tre eksisterende admin-overlayene (ADR 0062/0066/0082 `IngredientReviewDecision`,
> ADR 0082 `RecipeReviewDecision`, ADR 0085 `RecipeAdminState`) til én modell som også kan KORRIGERE
> data, ikke bare godkjenne/forkaste. Del av robusthetsplanen i
> `docs/architecture/oppskrift-ingrediens-robusthet.md`.

## Kontekst

Dagens review er «godkjenn/forkast»-aktig: admin kan akseptere/avvise et ingrediens-utkast, godkjenne/
forkaste en `needs_review`-oppskrift, eller skjule/slette en publisert oppskrift. Visjonen krever at
admin også skal kunne RETTE data direkte fra review-flaten – sette en tydelig mengde, velge riktig
Matvaretabellen-match, legge inn manglende næring/miljø/velferd/pris med kilde, flette inn en
underoppskrift, og rette steg/utstyr. Dagens tre overlay deler form (Supabase-tabell med `id uuid pk`
+ tekst-forretningsnøkkel uten FK + enum-beslutning + `reviewedBy?`/`notes?` + tidsstempler +
RLS-uten-policy, rekonsilert av et idempotent CLI), men hver dekker bare sin smale beslutning.

Kartleggingen (sju dypdykk) avdekket dessuten en rekke deterministiske grunner til at en oppskrift/
ingrediens BØR stoppes: sammensatt ingrediens som «ingrediens», dårlig definert mengde, `optional`,
mengde i fritekstnotat, beholder i utstyrslista som ikke brukes i stegene, og manglende miljø/velferd/
pris. Disse trenger et felles, handlingsbart review-objekt.

## Beslutning

To nye domenemodeller (`packages/domain/src/reviewIssue.ts`), som generaliserer presedensene:

1. **`ReviewIssue`** – et problem pipelinen oppdaget. Felter: `id` (deterministisk),
   `kind` (15-verdis vokabular, se under), `severity` (`blocker`|`warning`), `subjectType`
   (`recipe_candidate`|`ingredient`|`recipe_line`|`recipe_step`|`equipment`|`evidence`) med polymorfe
   pekere (`candidateId`/`ingredientId`/`linePosition`/`stepOrder`/`equipmentName`/`evidenceId`/
   `provenanceRunId`), `explanation` (norsk), `agentSuggestion?`, `context?` (jsonb-snapshot),
   `status` (`open`→`resolved`/`dismissed`), `detectedAt`. En `superRefine` håndhever at riktig peker
   finnes per `subjectType`.

2. **`ReviewResolution`** – admins beslutning om ett issue. Felter: `id`, `issueId`, `action`
   (`choose_match`|`enter_data`|`borrow_data`|`set_quantity`|`incorporate_subrecipe`|`edit_steps`|
   `remove`|`requeue`|`dismiss`), `freeText?`, `structuredPayload?` (jsonb), `reviewedBy?`, `notes?`,
   tidsstempler. En `superRefine` krever `freeText` for data-/innflettings-handlinger og
   `structuredPayload` for `choose_match`/`set_quantity`.

`kind`-vokabular: `uncertain_ingredient_match`, `missing_nutrition`, `manual_nutrition`,
`missing_micronutrients`, `borrowed_nutrition`, `composite_ingredient`, `ill_defined_quantity`,
`optional_ingredient`, `quantity_in_note`, `missing_environment`, `missing_welfare`, `missing_price`,
`unused_equipment`, `prep_cook_inconsistency`, `missing_kcal_scaling`.

### Hvor hver modell lever (viktig arkitekturvalg)

- **`ReviewIssue` lever som FIL-artefakt** under `data/pipeline/` (skrives av pipeline-steg), på linje
  med `evidence/`, `scores/`, `reviews/`. Dette følger «filer som innboks/arbeidsbenk»: issuet er
  pipeline-OUTPUT. Web-admin leser det read-only fra fil-køen (som `pipeline-admin.ts` i dag).
- **`ReviewResolution` lever i SUPABASE** («Supabase som fasit»): skrives av admin-server-actions
  (Vercel-runtime er read-only mot filsystemet), og effektueres av et idempotent **apply-CLI** som
  rekonsilierer fil-køen. Store semantiske endringer (innfletting av underoppskrift) lager en NY
  seeded kandidat og kjører hele pipelinen på nytt (ADR 0103).

### Deterministiske issue-id-er

`deriveReviewIssueId(...)` bygger en stabil id fra diskriminantene (`candidateId`/`ingredientId`/
`kind`/`linePosition`/`stepOrder`/`equipmentName`/`evidenceId`). Samme problem på samme mål gir alltid
samme id, slik at en `ReviewResolution` forblir koblet selv om pipelinen re-oppdager issuet – samme
prinsipp som deterministiske ingrediens-slugger i `apply-reviews`.

### Køen og angre

Den faktiske admin-køen = åpne issues uten en resolution (`pendingReviewIssues`, en join mellom
fil-issues og Supabase-resolusjoner). Én resolution per issue (upsert på `issueId`); angre = slett
resolusjonen + sett issuet tilbake til `open` (samme upsert/slett-mønster som de tre presedensene).
Audit-grunnlaget er det uforanderlige `ReviewIssue` + `reviewedBy`/tidsstempler på resolusjonen.

## Alternativer vurdert

- **Alt i Supabase (også issues).** Forkastet: pipelinen produserer issues og skriver allerede fil-
  artefakter; å splitte issue (fil) og resolution (Supabase) speiler det etablerte «innboks/fasit»-
  skillet og lar web-admin lese issues på samme read-only måte som resten av pipeline-køen.
- **Én tabell (issue + beslutning i én rad).** Forkastet: pipelinen (ikke admin) eier issuet; å skille
  pipeline-funn fra admin-beslutning gir renere audit/angre og lar et issue eksistere uløst.
- **Append-only resolusjons-logg.** Utsatt: dagens presedenser bruker upsert-én-rad + slett-på-angre;
  vi holder oss konsistente nå og kan utvide til full logg senere hvis behovet melder seg.

## Konsekvenser

- Ett felles, handlingsbart review-objekt for alle problemtyper – grunnmuren for de deterministiske
  pipeline-sjekkene (Fase 2) og den handlingsbare admin-flaten (Fase 3).
- Neste byggesteg: Supabase-migrasjon + repository for `review_resolutions`, fil-store for
  `review_issues`, og apply-CLI-et. De eksisterende smale overlayene kan migreres til denne modellen
  senere, men beholdes uendret inntil videre (ingen brytende endring nå).
- Ingen endring i eksisterende skjemaer, migrasjoner eller pipeline-steg i denne ADR-en; kun nye,
  additive domenemodeller med tester.

## Tillegg 2026-12-26: steg som nevner en fjernet ingrediens

Når en beslutning tar en ingrediens ut av oppskriften (`remove`), står den fortsatt i den gamle
fremgangsmåten. Tabbouleh hadde et steg med oliven etter at olivenene var fjernet.

- `planReviewResolutions` husker hva som er tatt ut (`Recipe.removedIngredientIds`), men ikke når ingrediensen
  står igjen på en annen linje.
- Agenten som skriver stegene på nytt, får beskjed om å utelate dem.
- Nevner et steg den likevel, blir det en `removed_ingredient_in_steps`-sak. Den holder publisering tilbake,
  men er en advarsel som kan avvises, fordi ordet kan bety noe annet («smør formen»). Løses med `edit_steps`.
