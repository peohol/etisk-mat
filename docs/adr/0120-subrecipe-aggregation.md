# ADR 0120: Underoppskrift-aggregering – flat ut underoppskriften til foreldrerettens skår

- Status: Akseptert
- Dato: 2026-06-27
- Relaterte: CLAUDE.md-prinsipp 8 (aggreger fra underliggende data, ikke naivt snitt av ferdige skårer);
  ADR 0111 (`composite_ingredient`-deteksjon), ADR 0114 (`incorporate_subrecipe` – routing til innboksen),
  ADR 0116 (intak av `recipe_submissions`), ADR 0037/0100 (massevektet oppskriftsaggregering),
  `packages/scoring/src/mass.ts`, `recipeScoresV1.ts`, `recipeHealthV2.ts`, `recipePrice.ts`,
  `recipeNutrients.ts`.

## Kontekst

`incorporate_subrecipe` (ADR 0114) lar admin sende en sammensatt «ingrediens» (f.eks. pico de gallo i
guacamole) videre som en EGEN oppskrift i innboksen, med provenance tilbake til foreldreretten. Den
underoppskriften kjøres gjennom hele pipelinen og skåres som en selvstendig rett. Det som GJENSTÅR
(uttrykkelig utsatt i ADR 0114) er den DYPE halvdelen: hvordan foreldrerettens skår skal ta opp i seg
underoppskriften.

CLAUDE.md-prinsipp 8 er ikke-forhandlelig: «Oppskriftsnivåskårer beregnes fra underliggende data, ikke
som naivt gjennomsnitt av ferdige ingrediensskårer.» En sammensatt rett må derfor IKKE behandles som én
svart boks med sin egen ferdige skår som mates inn i foreldreretten. Vi må flate underoppskriftens
UNDERLIGGENDE ingredienser inn i foreldreretten, slik at foreldrerettens massevektede aggregering ser de
faktiske råvarene.

### Hvordan dagens skåring fungerer (det vi bygger på)

Alle oppskriftsskårene deler nøyaktig ett grunnlag (`packages/scoring/src/mass.ts`):

```
resolveRecipeMassLines(recipe, ingredientsById) → { ingredientId, grams }[]  (+ uløste, med årsak)
```

`recipeScoresV1` (helse/miljø/dyrevelferd/etikk), `recipeHealthV2`, `estimateRecipePricePerServing` og
`estimateRecipeNutrientsPerServing` tar ALLE denne lista med masse-løste linjer og vekter
ingrediensenes bevis (per_100g/per_kg) etter `grams`. Evidens slås opp per `ingredientId` i en delt
`evidenceByIngredientId`-map. Det betyr at hvis vi kan PRODUSERE en korrekt liste av masse-løste linjer
for en foreldrerett der underoppskriften er erstattet av sine egne (masse-skalerte) ingrediensbidrag,
trenger ingen av de fire skårerne å endres. Aggregeringen blir riktig per konstruksjon.

## Beslutning

Innfør et deterministisk **flat-ut-lag** (flattening pre-pass) i `@etisk-mat/scoring` som, FØR skåring,
bygger en «effektiv» flat oppskrift der hver underoppskrift-linje er byttet ut med underoppskriftens
egne ingredienslinjer, masse-skalert til den mengden av underoppskriften foreldreretten bruker.
Skårerne kjører uendret på den effektive oppskriften.

### 1. Hvordan en linje refererer en underoppskrift (domene, additivt)

Legg til et VALGFRITT felt `subRecipeId: Id.optional()` på `RecipeIngredient`. Feltet er additivt:

- `ingredientId` forblir PÅKREVD og fungerer som linjens visnings-/plassholderidentitet for den
  sammensatte retten (f.eks. en kanonisk «pico de gallo»-ingrediens). Dermed fortsetter ALL eksisterende
  visning, deteksjon og review-logikk å virke uendret når `subRecipeId` ikke er satt.
- Når `subRecipeId` er satt, bærer linjen FORTSATT en mengde (`displayQuantity`/`canonicalQuantity`) –
  mengden av underoppskriften foreldreretten bruker (f.eks. «200 g pico de gallo»). Mengden resolves til
  masse på nøyaktig samme måte som enhver annen linje (`resolveIngredientMassGrams`).
- Lenkingen (å SETTE `subRecipeId` på en parent-linje når den inkorporerte underoppskriften er publisert)
  hører til pipeline-/apply-laget og er en senere slice (se «Gjenstår»). Dette ADR-et fastsetter kun
  datakontrakten og skåringssemantikken.

Migrasjon av `recipe_ingredients.sub_recipe_id` (nullable FK → `recipes`) er en egen
implementerings-slice; domeneskjemaet (Zod) er rent additivt og krever ingen migrasjon for å bli tatt i
bruk i skåringen (som leser domeneobjekter, ikke DB direkte).

### 2. Masse-skalert utflating

For en foreldrerett `P` med en linje `L` som har `subRecipeId = S`:

1. Resolv `L`s masse i gram (`parentLineGrams`) som for enhver linje.
2. Resolv underoppskriftens egne masse-løste linjer:
   `sub = resolveRecipeMassLines(S, ingredientsById)` → `Σ subGrams = subTotalGrams`.
3. Skaleringsfaktor `f = parentLineGrams / subTotalGrams` (merk: `subTotalGrams` er summen av kun de
   LØSTE underoppskrift-linjene, så skaleringen bevarer foreldrelinjens masse på de råvarene vi faktisk
   kan veie).
4. Erstatt `L` med én flat gram-linje per LØST underoppskrift-linje:
   `{ ingredientId: subLine.ingredientId, displayUnit: "g", displayQuantity: subLine.grams × f,
      canonicalUnit: "g", canonicalQuantity: subLine.grams × f }`.
5. **Bevar dekningshullet:** for hver ULØST underoppskrift-linje (krydder uten standardvekt osv.)
   injiseres en *uløst sentinel-linje* i den effektive oppskriften – en linje som selv vil resolve til
   `missing_canonical_mass` når skåreren kjører `resolveRecipeMassLines` på den effektive oppskriften
   (f.eks. `{ ingredientId: subLine.ingredientId, unspecifiedQuantity: true }`). Sentinelen bidrar ikke
   med masse, men teller i NEVNEREN (`totalLines`), slik at den effektive oppskriftens `massCoverage` –
   og de per-enhet-dekkede-masse-andelene skårerne bruker i confidence – speiler underoppskriftens
   FAKTISKE dekning. Uten dette ville en effektiv oppskrift av bare rene gram-linjer feilaktig se
   100 % masse-dekket ut, og «lavere confidence» for en ufullstendig underoppskrift ville aldri inntreffe
   (Codex P2, #315).

Fordi vi injiserer ferdig-resolvede GRAM-linjer for de løste linjene, trenger ikke skårerne å re-resolve
tetthet/`stk`/delenheter inne i underoppskriften – det er allerede gjort av underoppskriftens egen
masseresolusjon. Underoppskrift-ingrediensenes bevis ligger allerede i den delte
`evidenceByIngredientId`-mappen (samme `ingredientId`-nøkler), så per-100g/per-kg-vekting blir korrekt
uten ekstra arbeid.

Kollisjoner er ufarlige: dukker samme `ingredientId` opp både som en innfødt linje OG i underoppskriften,
får den effektive oppskriften to linjer med samme id og ulik masse. Massevektingen summerer per linje, og
evidens-oppslaget gir samme bevis for begge – matematisk korrekt.

### 3. Degradering når masse mangler (manglende data holder aldri retten tilbake)

I tråd med det vedtatte prinsippet (manglende data ⇒ caveat + lavere confidence, aldri blokkering):

- Mangler `parentLineGrams` (uspesifisert mengde, eller `stk` uten standardvekt) ELLER er
  `subTotalGrams = 0` (underoppskriften fikk ingen masse): da kan vi ikke skalere. Linjen flates IKKE ut;
  den faller tilbake til vanlig masseresolusjon for `ingredientId` (plassholderingrediensen) – dvs. den
  bidrar bare hvis plassholderen selv har masse/bevis – og det legges en forklarende caveat på rettens
  skår («underoppskrift X kunne ikke flates ut: mangler …»).
- Underoppskrift-linjer som selv mangler masse (krydder uten standardvekt osv.) bidrar ikke med masse,
  men injiseres som uløste sentinel-linjer (steg 5 over) slik at de TELLER i den effektive oppskriftens
  dekningsnevner. Dermed senker en ufullstendig underoppskrift rettens `massCoverage` og confidence
  framfor å skjules – dekningshullet forsvinner IKKE bare fordi linjen lå inne i en underoppskrift.
  Underoppskriftens egen massedekning rapporteres også i rettens caveats.

**Tillegg 2026-12-26 (#758, #748).** Når linjen er oppgitt i volum («2 ss pico de gallo») og plassholderen
ikke har noen tetthet, regnes tettheten ut fra underoppskriften selv: vekten av linjene som er oppgitt i
volum, delt på volumet av dem. De må utgjøre minst 80 % av vekten til underoppskriften
(`MIN_VOLUME_BASED_SHARE`). Pico de gallo er 354 g på 661 ml, altså 0,54 g/ml, så 2 ss veier ca. 16 g.
Mangler en linje i underoppskriften vekt, blir svaret «mangler», ikke et tall. Saken `missing_weight` på
hovedoppskriften navngir da råvaren og underoppskriften, for det er der vekten må på plass. Skårene får
forbeholdet «Vekten av «X» er regnet ut fra mengdene i oppskriften på den». Volumet av hakkede råvarer
pakker seg litt når de blandes, så tallet er et anslag på den lave siden. Linjer koblet til en
underoppskrift gir ikke saker om plassholderens egne data, og publiseringsklar (ADR 0190) måler råvarene i
underoppskriften i stedet for plassholderen.

### 4. Rekursjon og sykler

Utflatingen er rekursiv (en underoppskrift kan selv ha en underoppskrift) med to vakter:

- En `visited`-mengde av oppskrifts-id-er på stien hindrer sykler (A→B→A): en gjentatt id stopper
  rekursjonen for den grenen med en caveat.
- En maks rekursjonsdybde (foreslått 5) som hard backstop mot patologiske kjeder.

### 5. Provenance og `isExampleData`

- Utflatingen returnerer et strukturert `SubRecipeExpansion`-spor per ekspandert linje
  (`parentLineIngredientId`, `subRecipeId`, `parentLineGrams`, `subTotalGrams`, `scaleFactor`,
  antall injiserte linjer) for forklarbarhet og caveats.
- `isExampleData` forplanter seg: er en underoppskrift `isExampleData`, blir den effektive oppskriften (og
  dermed rettens skår) `isExampleData`. Dette føyer seg til skårerne som allerede OR-er `isExampleData`
  over linjenes ingredienser, men fanger nå også eksempel-status fra underoppskriften som ENTITET.
- Provenance for selve koblingen (hvilken pipeline-kjøring som satte `subRecipeId`) håndteres i lenke-
  slicen via `provenanceRunId`, som i øvrige felt.

### Arkitektur og plassering

Nytt rent, testbart modul `packages/scoring/src/subRecipeFlatten.ts`:

```ts
buildEffectiveRecipe(recipe, { recipesById, ingredientsById }) → {
  effectiveRecipe: Recipe,          // underoppskrift-linjer erstattet av masse-skalerte gram-linjer
  expansions: SubRecipeExpansion[], // forklarbarhet/provenance
  caveats: string[],                // mangler/sykler/dybde
}
```

`recipeScoresV1`/`recipeHealthV2`/pris/næring tar et VALGFRITT `recipesById` i input; mangler det, eller
har oppskriften ingen `subRecipeId`-linjer, er `effectiveRecipe === recipe` og oppførselen er identisk
(full bakoverkompatibilitet). Skårerne kjører deretter på `effectiveRecipe` som før.

## Konsekvenser

- Prinsipp 8 oppfylt for sammensatte retter: foreldrerettens helse/miljø/dyrevelferd/etikk/pris/næring
  beregnes fra underoppskriftens FAKTISKE råvarer, massevektet, ikke fra underoppskriftens ferdige skår.
- Null endring i de fire skåreren-formlene (ingen ny formelversjon nødvendig): utflatingen er et
  forberedende lag som gjenbruker `resolveRecipeMassLines`. Determinismen og forklarbarheten bevares.
- Additivt domenefelt (`subRecipeId`) – ingen brytende endring; eksisterende oppskrifter uten feltet er
  uberørt.

### Gjenstår (følgende slices, i rekkefølge)

1. **Domenefelt + test:** `subRecipeId` på `RecipeIngredient` (additivt, med superRefine-konsistens),
   Vitest.
2. **`buildEffectiveRecipe` + tester:** masse-skalert utflating, degradering, rekursjon/sykkel-vakt,
   `isExampleData`-forplantning, `SubRecipeExpansion`-spor.
3. **Wiring i skårerne:** valgfri `recipesById`; effektiv-oppskrift-pre-pass i `recipeScoresV1`,
   `recipeHealthV2`, pris og næring; caveat-gjennomstrømming.
4. **DB-migrasjon:** `recipe_ingredients.sub_recipe_id` (nullable FK → `recipes`), repository-mapping,
   verifisert i migrasjons-CI.
5. **Lenking i apply/pipeline:** sett `subRecipeId` på foreldrelinjen når den inkorporerte
   underoppskriften er publisert (kobler ADR 0114-routingen til denne aggregeringen ende-til-ende).
6. **Visning:** vis den utflatede sammensetningen (og «inneholder underoppskrift X»-merking) i
   oppskriftsvisningen.
