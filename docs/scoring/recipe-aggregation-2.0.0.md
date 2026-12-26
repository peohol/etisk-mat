# Oppskriftsskårer `recipeScoresV2` (rett-nivå) — velferd/etikk 2.0.0

> **Status:** GJELDENDE (ADR 0175), med tillegg for manglende velferdsdata og sammensatte varer i
> [`welfare-recipe-2.1.0.md`](welfare-recipe-2.1.0.md) (ADR 20261226-vn22). Implementert i `@etisk-mat/scoring` (`recipeScoresV2`,
> `recipeWelfareV2`, `recipeEthicsV2`). Erstatter velferds-/etikkdelen av
> [`recipe-aggregation-1.0.0.md`](recipe-aggregation-1.0.0.md) (som beholdes som historikk). Helse og
> miljø er UENDRET.

## Aggregering per dimensjon

| Dimensjon | Metode | Versjon |
| --- | --- | --- |
| Helse | Rettens massevektede næringsprofil per 100 g → nutrient profiling + kostråd-matgruppe (uendret) | `health-recipe@1.3.0` |
| Miljø | Massevektet intensitet per kg per indikator (uendret) | `environment-recipe@1.1.0` |
| Dyrevelferd | KALORIVEKTET potensmiddel (r = 0,5) over rettens linjer; plantebasert rett → 100 | `welfare-recipe@2.1.0` |
| Etikk | FELLES vektet geometrisk middel 0,30/0,35/0,35 for ALLE oppskrifter; caps/veto videreført | `ethics-recipe@2.0.0` |

## Dyrevelferd: kalorivektet potensmiddel

For hver ingredienslinje i:

- `cᵢ = masse_g/100 × kcal/100 g` (kaloribidraget; masse fra masselaget, kcal fra `kcal`-bevis).
- Plantelinjer: `qᵢ = 1`.
- Animalske linjer: `qᵢ = √(vᵢ/100)`, der `vᵢ ∈ [0,100]` er ingrediensens `welfare@1.0.0`-skår.

```
V = 100 · ( Σ cᵢ·qᵢ / Σ cᵢ )²   =   100 · ( p₀ + Σⱼ pⱼ·√(vⱼ/100) )²
```

`p₀` = planteandel av totale kalorier, `pⱼ` = animalsk ingrediens `j` sin kaloriandel (Σ = 1). Koden
bruker første form.

### Egenskaper

- Helt plantebasert rett → `V = 100`.
- Rett med kun én animalsk ingrediens → `V = vᵢ` (rettskåren = ingrediensens velferdsskår).
- Å erstatte plantekalorier med animalske kalorier med skår < 100 (ved uendret total) senker `V`.
- Lave ingrediensskårer påvirker mer enn ved et aritmetisk snitt, men mildere enn et rent produkt.
- En liten kaloriandel gir liten påvirkning (én ts smør ≈ ingen endring).
- **Invarians:** å dele en linje i flere identiske linjer endrer ikke `V`. Ingen ingrediensantallsstraff.

> **Merk (normalisert egenskap, ikke absolutt skade):** `V` måler en normalisert egenskap ved retten,
> ikke total dyrevelferdsskade. En normalisert intensitetsskår kan derfor ikke garantere at det å gjøre
> en oppskrift større ved å legge til ekstra kalorier aldri forbedrer skåren. Den relevante monotonien er
> at animalske kalorier med skår < 100 trekker ned NÅR de erstatter plantekalorier ved uendret total.

## Etikk: felles formel

```
E = 100 · (Helse/100)^0,30 · (Miljø/100)^0,35 · (Dyrevelferd/100)^0,35
```

Brukes for ALLE oppskrifter, også veganske (der `V = 100` ⇒ velferdsleddet = 1). Forklaringsfaktorene
viser alltid 0,30/0,35/0,35. Caps: dyrevelferd < 20 → tak 25; miljø < 15 → tak 30. Kritiske velferdsflagg
gir etiske vetoer knyttet til ingrediens-ID-ene. `composeRecipeEthicsV2` er atskilt fra ingrediensnivåets
`composeEthics` (som beholder plantegrenen 0,50/0,50) – ingen implisitt gren kan bruke feil formel.

## Manglende data (konservativt)

| Tilfelle | Resultat |
| --- | --- |
| Ingen animalske ingredienser (vegansk) | Dyrevelferd = vurdert 100. Trenger ikke kaloridata. Confidence følger masse-/klassifiseringsdekning. |
| Animalsk ingrediens uten velferdsdata (ikke fisk), også honning og varer med ukjent innhold (pesto, buljong, «husets saus») | Regnes uten ingrediensen når utslaget er lite, ellers med lånt skår. Leseren får en merknad ([2.1.0](welfare-recipe-2.1.0.md)). |
| Sammensatt vare med dokumentert animalsk andel (majones) | Bare den animalske delen av kaloriene teller som dyr ([2.1.0](welfare-recipe-2.1.0.md)). |
| Vare der noen merker har melk eller egg (loff) | Regnes uten animalsk bidrag. Forklaringen sier «regnet med loff uten melk og egg» og kaller ikke retten plantebasert. |
| Animalsk ingrediens uten kalori-/massegrunnlag | «Ikke vurdert» (`unassessed_missing_calories`). ALDRI antatt null kalorier. |
| Animalsk pynt, stekefett eller smakssetting uten oppgitt mengde («til dryssing», «etter smak», ADR 0054) | Neglisjerbar: holdes utenfor beregningen, blokkerer ikke. |
| Animalsk ingrediens uten oppgitt mengde ellers, også en valgfri (egg i stekt ris) | «Ikke vurdert»: mengden er ukjent, ikke liten (`isMinorUseLine`, #714). |
| Planteingrediens uten kaloridata | Konservativt holdt utenfor nevneren (kan ikke heve skåren), caveat + senket confidence. Ikke ved ukjent kategori. |
| Animalsk rett med uvurdert dyrevelferd | Ingen endelig etikk (`null` + forklaring). Aldri planteformelen. Retten vises fortsatt. |

Fiskens strenge føre-var-modell i `welfare@1.0.0` regnes som en (lavkonfidens) vurdering, ikke et hull.

## Confidence

- **Vegansk:** masse-/klassifiseringsdekning.
- **Animalsk:** kaloriveid `welfare@1.0.0`-confidence × kalori-dekning (andel av løst masse med kcal) ×
  massedekning.
- Ingredienser uten vekt navngis i forbeholdene, og skilles fra ingredienser uten kaloridata (#582).
- **Etikk:** geometrisk middel av delskårenes confidence med samme eksponenter (0,30/0,35/0,35).

## Diskriminert union (typesikkerhet)

`RecipeWelfareV2Result` er en diskriminert union på `kind` som gjør motstridende tilstander umulige:
`vegan` / `animal` (begge `assessed: true` med `score`; `animal` har `gap` når velferdsdata mangler) og
`unassessed_missing_calories` (`assessed: false` med `reason` + `unassessedIngredientIds`).

## Konsumenter (migrert til `recipeScoresV2`)

- `apps/worker/src/pipeline/steps.ts` (`runScoreStep`) og `reassess.ts` (`CURRENT_RECIPE_FORMULA_VERSIONS`).
- `apps/web/src/lib/recipe-data.ts` (`pipelineRecipeView`, `scoresFromRecipeResult`).

## Avgrensning mot ingrediensnivået

`welfare@1.0.0` og `ethics@1.0.0` (ingrediens) er uendret. `recipeScoresV1` er fjernet; helse-/miljø-
aggregeringen er flyttet uendret til `recipeAggregateCommon.ts` og deles av `recipeScoresV2`.
