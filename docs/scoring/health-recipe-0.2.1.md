# Oppskrifts-helseskår `health-recipe@0.2.1`

> **Status:** FORELØPIG og HEURISTISK – ikke en validert helseskår. Erstatter
> `health-recipe@0.1.0` (se `health-recipe-0.1.0.md`). Skårer på eksempeldata er merket
> `isExampleData`.

Implementert i `@etisk-mat/scoring` (`recipeHealthScore`). Kombinerer ingrediensenes
`health@0.2.0` vektet etter masse.

## Versjonshistorikk

- **0.2.0:** massevektet aggregering som bruker ingrediensformelen `health@0.2.0` (sukker + mettet
  fett). Massevekting, dekning og confidence uendret fra `0.1.x`.
- **0.2.1:** la til forklarende **per-porsjon-massekontekst** i `explanation.caveats`. Selve
  skåren (`value`/`confidence`/`basis`) er uendret, men siden den produserte `Score`-payloaden
  (forklaringen) endret seg, bumpes `formulaVersion` slik at versjonen forblir en pålitelig
  reproduserbarhetsnøkkel. `dataVersion` (`health@0.2.0+mass@0.1.0`) er uendret – inndataene er like.

## Inndata

`recipeHealthScore({ recipe, ingredientsById, evidenceByIngredientId }, options?)`:

- `recipe: Recipe`
- `ingredientsById: ReadonlyMap<string, Ingredient>` – tetthet + næringsskår.
- `evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>` – næringstall per ingrediens.
- `options.computedAt?` – default faktisk tidspunkt; tester/eksempler kan sende et fast tidsstempel.

## Algoritme

For hver linje: slå opp ingrediens (mangler → uløst `missing_ingredient`); finn masse via masselaget
(`ml` uten tetthet → uløst `missing_density`); beregn ingrediensens `health@0.2.0`. Aggregér løste
linjer som massevektet snitt:

```
value = clamp( Σ(gramsᵢ × healthᵢ) / Σ(gramsᵢ), 1, 100 )   // basis per_100g (intensivt snitt)
```

## Delvis dekning

Kaster ikke. Uløste linjer utelates, listes i `explanation.caveats`, og senker confidence. Hvis
**ingen** linjer kan beregnes: baseline-skår (50) med confidence 0.

## Confidence

```
coverage    = løste linjer / totalt antall linjer
weightedConf = Σ(gramsᵢ × confidenceᵢ) / Σ(gramsᵢ)
confidence  = clamp(coverage × weightedConf, 0, 1)
```

`weightedConf` arver ingrediensskårenes confidence, som med `health@0.2.0` faller når noen av de
fem næringsvariablene mangler.

## Output

En `Score`: `subjectType="recipe"`, `dimension="health"`, `basis="per_100g"`,
`formulaVersion="health-recipe@0.2.1"`, `dataVersion="health@0.2.0+mass@0.1.0"`, `computedAt`,
`isExampleData` (true hvis oppskriften eller en ingrediens er eksempeldata), og `explanation` med
massevektede ingrediensbidrag, uløste linjer og forbehold.

## Per-porsjon-masse (forklarende kontekst)

`estimateServingMassGrams(recipe, ingredientsById)` gir strukturert kontekst:
`totalResolvedMassGrams`, `estimatedServingMassGrams = totalResolvedMassGrams / recipe.servings`,
`servings`, `massCoverage` (løste/totalt linjer) og `unresolvedMassLines`. `recipeHealthScore`
legger dette inn i `explanation.caveats` (lesbart).

**VIKTIG:** dette er FORKLARENDE metadata, ikke skårbasisen. Skåreverdien er fortsatt et massevektet
per-100g-snitt; per-porsjon-massen endrer verken `value`, `confidence` eller `basis`. Ved
ufullstendig massedekning er porsjonsmassen en **delsum** (kun løste linjer) og merkes som
ufullstendig i `caveats`.

## Begrensninger

- Heuristisk – ikke validert. Samme variabelsett som `health@0.2.0`.
- Per-porsjon er forklarende kontekst, ikke egen skårbasis (basis fortsatt `per_100g`).
- Lagrer ingenting; faktatall bør ha `AttributeProvenance` før publiserte skårer.

## Versjonering

Endringer i vekting, dekning, confidence-logikk **eller den produserte forklaringen** bumper
versjonen og dokumenteres her.
