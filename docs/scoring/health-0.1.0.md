# Health-formel `health@0.1.0` (ingrediensnivå)

> **Erstattet av `health@0.2.0`** (se `health-0.2.0.md`), som la til sukker + mettet fett som
> negative variabler. Denne filen beholdes som historikk.

> **Status:** FORELØPIG og HEURISTISK. Dette er ikke en validert, endelig helseskår. Formelen er
> transparent og versjonert slik at den kan forbedres og etterprøves. Ingen helsepåstand uten
> kildebelagt `EvidenceItem`. Verdier på eksempeldata er merket `isExampleData: true`.

Implementert i `@etisk-mat/scoring` (`healthScore`). Beregner kun **ingrediensnivå** – ingen
oppskriftsaggregering ennå.

## Inndata

`healthScore({ ingredient, evidence }, options?)`:

- `ingredient: Ingredient`
- `evidence: EvidenceItem[]` – strukturerte næringstall.
- `options.computedAt?` – overstyr beregningstidspunktet. **Default er faktisk tidspunkt**
  (`new Date().toISOString()`), slik at `computedAt` reflekterer når skåren ble beregnet
  (ferskhet/provenance). Tester/eksempler kan sende et fast tidsstempel for determinisme.

### Hvilke EvidenceItem som brukes

Et bevis tas med bare hvis ALT stemmer:

- `subjectType === "ingredient"` og `subjectId === ingredient.id`
- `dimension === "health"`
- `valueBasis === "per_100g"`
- `value` er satt, og `valueUnit` er en støttet enhet (under)

Første treff per enhet vinner. Alt annet ignoreres (og teller som «manglende variabel»).

## Variabler (bevisst få i 0.1.0)

| Enhet (`valueUnit`) | Rolle | Vekt | Tak |
| --- | --- | --- | --- |
| `g_fiber` | positiv | +4 / g | +30 |
| `g_protein` | positiv | +3 / g | +30 |
| `g_salt` | negativ | −15 / g | −60 |

Vekter og tak er **illustrative heuristikker**, ikke validerte. Sukker og mettet fett er IKKE med
ennå: de krever nye `EvidenceValueUnit`-verdier (`g_sugar`, `g_saturated_fat`) OG en koordinert
oppdatering av DB-CHECK på `evidence_items` – bevisst utelatt fra denne PR-en (se TODO). Vitaminer
og mineraler er også bevisst utelatt.

## Skåringslogikk

```
value = 50 (baseline)
      + min(fiber_g  × 4, 30)
      + min(protein_g × 3, 30)
      − min(salt_g   × 15, 60)
value = clamp(value, 1, 100)
```

Negative næringsverdier behandles som 0 (defensivt). Resultatet er alltid i `[1, 100]`.

## Confidence

```
coverage   = antall funne variabler / 3
avgEvidence = snitt av brukte EvidenceItem.confidence (0 hvis ingen)
confidence = clamp(coverage × avgEvidence, 0, 1)
```

Dermed blir confidence lav når få variabler finnes (dekning) ELLER når bevisene har lav confidence.
Full dekning med sterke bevis (0.8) gir ~0.8; én variabel av tre gir maks ~0.33 × bevis-confidence.

## Output

En `Score`:

- `dimension = "health"`, `subjectType = "ingredient"`, `subjectId = ingredient.id`
- `basis = "per_100g"`, `value ∈ [1, 100]`, `confidence ∈ [0, 1]`
- `formulaVersion = "health@0.1.0"`, `dataVersion = "health-nutrients@0.1.0"`, `computedAt`
- `explanation`: `summary`, `factors[]` (per variabel: fortegnsbærende bidrag + `evidenceIds` + note),
  `evidenceIds[]` (alle brukte), `caveats[]` (heuristisk-forbehold + manglende variabler + dekning)
- `isExampleData = ingredient.isExampleData`

## Begrensninger

- Heuristisk – ikke vitenskapelig validert. Vektene er ikke kalibrert mot helseutfall.
- Få variabler (fiber/protein/salt). Sukker/mettet fett/energitetthet/vitaminer mangler.
- `densityGramPerMl` og næringstall bør ha `AttributeProvenance` (kilde/bevis) før bruk i
  PUBLISERTE skårer. Formelen håndhever ikke dette.
- Ingen oppskriftsaggregering.

## Versjonering

Enhver endring av variabler, vekter, tak eller confidence-logikk skal bumpe versjonen (f.eks.
`health@0.2.0`) og dokumenteres i en ny fil her.
