# Oppskrifts-helseskår `health-recipe@0.1.0`

> **Erstattet av `health-recipe@0.2.0`** (se `health-recipe-0.2.0.md`), som bruker ingrediens-
> formelen `health@0.2.0`. Denne filen beholdes som historikk.

> **Status:** FORELØPIG og HEURISTISK – ikke en validert helseskår. Bygger på den heuristiske
> `health@0.1.0` (ingrediensnivå) og masselaget. Skårer på eksempeldata er merket `isExampleData`.

Implementert i `@etisk-mat/scoring` (`recipeHealthScore`). Kombinerer ingrediensenes
`health@0.1.0` vektet etter masse. **Utvider ikke** næringsvariablene (fortsatt fiber/protein/salt).

## Inndata

`recipeHealthScore({ recipe, ingredientsById, evidenceByIngredientId }, options?)`:

- `recipe: Recipe`
- `ingredientsById: ReadonlyMap<string, Ingredient>` – ingrediensdata (tetthet + næringsskår).
- `evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>` – næringstall per ingrediens.
- `options.computedAt?` – default faktisk tidspunkt; tester/eksempler kan sende et fast tidsstempel.

## Algoritme

For hver oppskriftslinje:

1. Slå opp ingrediensen. Mangler den → linjen er **uløst** (`missing_ingredient`).
2. Finn masse i gram via masselaget (`resolveIngredientMassGrams`). `ml` uten tetthet → **uløst**
   (`missing_density`).
3. For løste linjer: beregn ingrediensens `health@0.1.0` fra dens `EvidenceItem`-tall.

Aggreger de løste linjene som et **massevektet snitt** av ingrediensenes helseverdier:

```
value = clamp( Σ(gramsᵢ × healthᵢ) / Σ(gramsᵢ), 1, 100 )
```

Dette er en intensiv «per 100 g av oppskriftens samlede masse»-verdi, derfor `basis = "per_100g"`
(domenet har ingen `per_recipe`-basis, og verdien er ikke en ekstensiv total).

## Delvis dekning

Uløste linjer kaster ikke. De utelates fra beregningen, listes i `explanation.caveats`, og senker
confidence. Hvis **ingen** linjer kan beregnes, returneres en **baseline-skår (50) med confidence 0**
(bevisst valg for et enklere API; tydelig forklart i `caveats`).

## Confidence

```
coverage    = løste linjer / totalt antall linjer
weightedConf = Σ(gramsᵢ × confidenceᵢ) / Σ(gramsᵢ)   (massevektet snitt av ingrediensskårenes confidence)
confidence  = clamp(coverage × weightedConf, 0, 1)
```

- `coverage` faller når linjer mangler ingrediens/tetthet (masse for uløste linjer er ukjent, så
  linjeandel er den ærlige tilnærmingen).
- `weightedConf` arver ingrediensskårenes confidence, som igjen er lav når næringsvariabler mangler
  (`health@0.1.0`-dekning). Dermed påvirker manglende næringsvariabler oppskriftens confidence.

## Output

En `Score`: `subjectType="recipe"`, `subjectId=recipe.id`, `dimension="health"`, `basis="per_100g"`,
`value ∈ [1,100]`, `confidence ∈ [0,1]`, `formulaVersion="health-recipe@0.1.0"`,
`dataVersion="health@0.1.0+mass@0.1.0"`, `computedAt`, `isExampleData` (true hvis oppskriften eller
en av ingrediensene er eksempeldata), og `explanation`:

- `factors[]` – per løste ingrediens: massevektet bidrag (`massShare × health`), `weight = massShare`,
  `evidenceIds`, og note med gram/andel/helse/confidence.
- `evidenceIds[]` – alle brukte bevis.
- `caveats[]` – heuristisk-forbehold, uløste linjer (med årsak), dekningsgrad, ev. eksempeldata.

## Begrensninger

- Heuristisk – ikke validert. Massevekting av normaliserte per-100g-skårer er en forenkling.
- Samme variabelsett som `health@0.1.0` (fiber/protein/salt); ingen sukker/mettet fett/energi.
- `densityGramPerMl` og næringstall bør ha `AttributeProvenance` før bruk i PUBLISERTE skårer.
- Lagrer ingenting (ingen repository/DB-bruk).

## Versjonering

Endringer i vekting, dekning eller confidence-logikk skal bumpe versjonen og dokumenteres her.
