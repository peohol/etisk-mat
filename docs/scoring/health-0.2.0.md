# Health-formel `health@0.2.0` (ingrediensnivå)

> **Status:** FORELØPIG og HEURISTISK. Ikke en validert, endelig helseskår. Erstatter
> `health@0.1.0` (se `health-0.1.0.md`). Ingen helsepåstand uten kildebelagt `EvidenceItem`.

Implementert i `@etisk-mat/scoring` (`healthScore`). Ingrediensnivå – oppskriftsaggregering ligger i
`health-recipe@0.2.1` (`health-recipe-0.2.1.md`).

## Endring fra 0.1.0

Lagt til to **negative** variabler: sukker (`g_sugar`) og mettet fett (`g_saturated_fat`).
Forventet antall variabler for dekning/confidence er nå **5** (var 3). Krevde å utvide
`EvidenceValueUnit` og oppdatere CHECK på `evidence_items.value_unit` (egen migrasjon).

## Inndata

`healthScore({ ingredient, evidence }, options?)`. Et bevis brukes bare hvis:
`subjectType="ingredient"` & `subjectId=ingredient.id`, `dimension="health"`,
`valueBasis="per_100g"`, og `valueUnit` er en støttet enhet. Første treff per enhet vinner.

## Variabler (per 100 g)

| Enhet (`valueUnit`) | Rolle | Vekt | Tak |
| --- | --- | --- | --- |
| `g_fiber` | positiv | +4 / g | +30 |
| `g_protein` | positiv | +3 / g | +30 |
| `g_salt` | negativ | −15 / g | −60 |
| `g_sugar` | negativ | −2 / g | −30 |
| `g_saturated_fat` | negativ | −3 / g | −30 |

Vekter og tak er **illustrative heuristikker**, ikke validerte. Vitaminer/mineraler og energitetthet
er bevisst utelatt.

## Skåringslogikk

```
value = 50 (baseline)
      + min(fiber_g   × 4, 30)
      + min(protein_g × 3, 30)
      − min(salt_g    × 15, 60)
      − min(sugar_g   × 2, 30)
      − min(satfat_g  × 3, 30)
value = clamp(value, 1, 100)
```

Negative næringsverdier behandles som 0 (defensivt). Resultatet er alltid i `[1, 100]`.

## Confidence

```
coverage   = antall funne variabler / 5
avgEvidence = snitt av brukte EvidenceItem.confidence (0 hvis ingen)
confidence = clamp(coverage × avgEvidence, 0, 1)
```

Full dekning (5 variabler) med sterke bevis (0.8) gir ~0.8; én variabel gir maks ~0.16 × bevis.

## Output

En `Score`: `dimension="health"`, `subjectType="ingredient"`, `basis="per_100g"`, `value ∈ [1,100]`,
`confidence ∈ [0,1]`, `formulaVersion="health@0.2.0"`, `dataVersion="health-nutrients@0.2.0"`,
`computedAt` (default faktisk tidspunkt; option for determinisme), `explanation` (factors med
fortegnsbærende bidrag + `evidenceIds`, brukte/manglende variabler + dekning i `caveats`),
`isExampleData = ingredient.isExampleData`.

## Begrensninger

- Heuristisk – ikke vitenskapelig validert; vektene er ikke kalibrert.
- Fortsatt få variabler; ingen energitetthet, vitaminer/mineraler eller tilsatt-vs-totalt sukker.
- Næringstall bør ha `AttributeProvenance` før bruk i PUBLISERTE skårer.
- Ingen oppskriftsaggregering her (se `health-recipe@0.2.1`).

## Versjonering

Enhver endring av variabler, vekter, tak eller confidence-logikk bumper versjonen og dokumenteres
i en ny fil her.
