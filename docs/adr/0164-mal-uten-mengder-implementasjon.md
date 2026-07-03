# ADR 0164: Mal uten mengder – implementasjon av ruting til vurdering

- Status: Vedtatt
- Dato: 2026-07-03
- Bygger på: ADR 0163 (retningsvalg, alternativ 3), ADR 0093/0098 (readiness-/tom-side-gate),
  ADR 0102/0103 (review-issues), ADR 0148 (blocker-aware needs_review), ADR 0160 (vurderingssiden),
  ADR 0161 (publiserings-guard).

## Kontekst

ADR 0163 valgte retning for «komponer selv»-/teknikk-maler der ALLE ingredienslinjer er uspesifiserte
(«etter smak») eller garnityr (jf. «Stekt ris», Fase A-funn #3): rut dem til `needs_review` med de
deterministiske `ill_defined_quantity`-blockerne, i stedet for å parkere dem i datautfyllings-køen
(`blocked_on_ingredients`) som fill-in aldri kan tømme. ADR 0163 gjennomførte kun strakstiltaket
(ærlig hold-tilbake-forklaring + fill-in-vakt) og lot hovedimplementasjonen stå til egen PR. Denne
ADR-en dokumenterer den faktiske implementasjonen.

## Beslutning

### 1. Ruting i bevissteget (`runGatherEvidenceStep`)

Etter levedyktighets-vurderingen (`assessIngredientReadiness`) rutes den rendyrkede mal-klassen
DIREKTE til `needs_review` FØR hold-tilbake-sjekken:

```
!readiness.viable && readiness.substantialLines === 0 && readiness.unspecifiedLines > 0
```

Betingelsen treffer KUN den rendyrkede mala (null substansielle linjer, minst én uspesifisert) – ikke
andre `viable === false`-tilstander (tomme ingredienssider, kun-vann, kun-garnityr uten uspesifiserte
linjer), som fortsatt går til `blocked_on_ingredients`. De deterministiske formbaserte review-issuene
(`detectRecipeShapeReviewIssues` – én `ill_defined_quantity`-blocker per uspesifisert linje) skrives som
fil-artefakt, og kandidaten avanseres `canonicalized → needs_review`. Ingen `lastError` settes: dette er
en normal ruting, ikke et stoppet forsøk – forklaringen ligger i review-issuene admin faktisk løser.

Ruten krever at review-issue-artefaktet KAN persisteres (`stores.reviewIssues`). Uten en slik store
faller vi trygt tilbake til den ærlige hold-tilbake-køen (ADR 0163), slik at en `needs_review`-kandidat
aldri står uten noe å løse.

### 2. Statusmaskin (`RECIPE_CANDIDATE_TRANSITIONS`)

Ny, eksplisitt overgang `canonicalized → needs_review`. Dette er den ENESTE veien inn i `needs_review`
uten skårer; alle andre `needs_review`-kandidater er skåret først (via `reviewed`). Overgangen er ærlig –
vi hopper IKKE gjennom mellomstatuser (`evidence_gathered`/`scored`/…) retten aldri faktisk passerte.

### 3. `set_quantity` utløser requeue (`planReviewResolutions`)

En ny mengde endrer linjens MASSE, som alle masse-vektede skårer bygger på. `set_quantity` setter derfor
nå `requeue = true`, slik at retten re-skåres mot den nye mengden. For mal-ruten er dette avgjørende:
kandidaten har INGEN skårer (den gikk `canonicalized → needs_review`), så `set_quantity` + requeue er
nettopp det som tar den gjennom bevis → skåring → review for FØRSTE gang. (Fikser samtidig en latent
skjevhet i den vanlige løypa, der en `set_quantity` uten requeue ellers ville publisert skårer beregnet
før mengden ble satt.)

### 4. Arbeidskopi synkes ved apply (`apply-review-issues`)

Pipeline-stegene leser oppskriftens ARBEIDSKOPI (`work/<id>/recipe.json`), mens `apply-review-issues`
tidligere bare skrev det importerte utkastet (`recipes/<recipeId>.json`). En requeue re-skårer
arbeidskopien, så uten synk ville `set_quantity`/`choose_match`/`link_subrecipe` blitt re-skåret mot den
UTDATERTE oppskriften. `apply-review-issues` skriver nå BEGGE når oppskriften endres (`saveWorkRecipe`).

## Konsekvenser

- 100 %-uspesifiserte maler havner i vurderingsflaten (ADR 0160) med «uklar mengde»-kort admin løser med
  `set_quantity` (eller forkaster) – ikke lenger i en blindvei. Requeue kjører bevis → skåring → review
  som normalt, og resultatet blir `published`/`needs_review` etter de vanlige reglene.
- Kandidaten har med vilje ingen skårer i `needs_review`-tilstanden. Vurderingssiden re-beregner
  deterministisk fra fil + resolusjoner (ADR 0160) og tåler manglende skår; publiserings-gaten
  (`apply-recipe-reviews`) laster skårer ved publisering og HOPPER OVER en skårløs kandidat – prinsipp 9
  (ingen publisering uten kilde/skår) er dermed opprettholdt også når admin overstyrer blokkere (ADR 0148).
- Publiserings-guarden (ADR 0161) og tom-ingrediensside-gaten (ADR 0098) er uendret: sistnevnte gjelder
  substansielle linjer og berører ikke den rendyrkede mala (null substansielle linjer).
- `deriveReviewIssueId` er deterministisk, så en `set_quantity`-resolusjon admin gir på et issue kobles
  fortsatt riktig ved re-kjøring.
