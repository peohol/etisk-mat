# ADR 0121: `link_subrecipe` – admin-bekreftet lenking av en sammensatt linje til en publisert underoppskrift

- Status: Akseptert
- Dato: 2026-06-28
- Relaterte: ADR 0120 (underoppskrift-aggregering, slice 5c), ADR 0111 (`composite_ingredient`-deteksjon),
  ADR 0114 (`incorporate_subrecipe`), ADR 0118 (`choose_match` + autocomplete-mønsteret), ADR 0102/0103
  (review-modell + apply-lag). CLAUDE.md-prinsipp 8.

## Kontekst

ADR 0120 gjorde skåringen i stand til å aggregere en underoppskrift fra dens FAKTISKE råvarer (massevektet)
så snart en oppskriftslinje bærer en `subRecipeId`. Det som gjensto (slice 5c) var **lenkingen**: å sette
`subRecipeId` på foreldrelinjen når den sammensatte «ingrediensen» (f.eks. pico de gallo i guacamole) finnes
som en egen, publisert oppskrift.

Provenansen fra `incorporate_subrecipe` (ADR 0114) ligger i dag bare som et fri-tekst-`note` på
`RecipeSubmission`. En fullstendig AUTOMATISK lenking ville krevd strukturert parent-provenans gjennom hele
pipelinen (submission → intak → kandidat → publisert oppskrift) pluss et nytt koblingssteg.

Repo-eier valgte (2026-06-28) en **admin-bekreftet** lenking framfor helautomatisk: mindre «magi», admin i
kontroll, og den passer den eksisterende review-modellen.

## Beslutning

Innfør en ny review-handling **`link_subrecipe`** på `composite_ingredient`-issues, som setter `subRecipeId`
på foreldrelinjen til den oppskriften admin bekrefter, og re-køer foreldreretten for re-skåring.

Detektoren gjør det meste av jobben allerede: `composite_ingredient` (ADR 0111) flagger en linje hvis navn
har EKSAKT tittelnøkkel-match mot en kjent oppskrift i korpuset. Vi tråder den matchede oppskriftens **id**
gjennom (i tillegg til tittelen den alt bærer), så lenkingen kan FORHÅNDSFYLLES med den foreslåtte
underoppskriften – admin bekrefter eller overstyrer.

### Effektuering (deterministisk apply-lag, `planReviewResolutions`)

For et `composite_ingredient`-issue med en `link_subrecipe`-resolusjon:

1. `structuredPayload.subRecipeId` (ikke-tom streng) leses; mangler den, hoppes beslutningen over med en grunn.
2. Selvreferanse avvises (`subRecipeId === recipe.id`).
3. Foreldrelinjen får `subRecipeId` satt (`ingredientId` beholdes som visnings-/plassholderidentitet, ADR 0120).
4. `requeue = true` (re-skåring flater nå ut underoppskriftens råvarer) og issuet markeres `resolved`.

Apply-laget er rent (ingen stores): vi validerer ikke at id-en finnes i korpuset – gjør den ikke det,
degraderer skåringen grasiøst (utflatingen hopper over en uoppløselig underoppskrift med en caveat,
ADR 0120) og admin får et tydelig signal ved re-skåring. Dette speiler `choose_match` (ADR 0117/0118).

### Handlingskatalog

`resolutionActionsForIssueKind("composite_ingredient")` tilbyr nå
`["link_subrecipe", "incorporate_subrecipe", "dismiss", "requeue"]`. `link_subrecipe` er PRIMÆR (den
faktiske prinsipp-8-fiksen når underoppskriften finnes); `incorporate_subrecipe` beholdes for når den ikke
finnes ennå (oppretter den i innboksen, ADR 0114). Typisk flyt: `incorporate_subrecipe` først (oppretter
underoppskriften) → senere `link_subrecipe` (når den er publisert; detektoren re-fyrer da med en
tittelmatch og forhåndsfyller id-en).

`link_subrecipe` krever `structuredPayload` (med `subRecipeId`), på linje med `choose_match`.

## Konsekvenser

- Lenkingen lukker den siste sløyfen i ADR 0120: admin kan koble en sammensatt linje til den publiserte
  underoppskriften, og foreldrerettens skår beregnes da fra de underliggende råvarene (prinsipp 8).
- Gjenbruker review-/apply-/autocomplete-mønstrene (ADR 0117/0118) – ingen ny pipeline-provenans nødvendig.
- Additivt: ny handling + nytt valgfritt detektor-felt (`matchedRecipeId`); eksisterende flyter uendret.
- **Gjenstår (egen slice):** review-skjemaet (web) tilbyr `link_subrecipe`-feltet med autocomplete over
  oppskriftskorpuset (forhåndsfylt fra `matchedRecipeId`). Denne ADR-en + apply-effektueringen er
  fundamentet; UI-et kobles på etter samme mønster som `choose_match`-datalisten (ADR 0118).

## Tillegg 2026-12-26: agentene kan koble, og koblingen må gi vekt (#758)

`link_subrecipe` er også lov for `missing_weight`, så agentene kan koble «2 ss pico de gallo» i guacamole
til oppskriften. Før forslaget lages, og igjen når det lagres, sjekker `checkSubRecipeLink`
(`packages/scoring`) at oppskriften finnes og er publisert, at den ikke viser tilbake til retten, og at
linjen får en vekt. Ellers avvises koblingen med grunnen. Kontrolløren ser vekten av linjen og råvarene med
gram (`preview.subRecipe`). Apply-laget i pipelinen er uendret: blir underoppskriften borte senere, holder
`missing_weight` retten tilbake.
