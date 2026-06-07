# @etisk-mat/scoring

Versjonerte skåringsfunksjoner og forklarbare beregningshjelpere.

> **Status (v1):** Skårene er **versjonerte placeholdere** som returnerer tydelig merkede
> eksempel-skårer (`isExampleData: true`, confidence i nederste bånd). Ingen reell, vitenskapelig
> skåring ennå. Se `docs/scoring/principles.md`.

## Innhold

- `healthScore` / `environmentScore` / `welfareScore` / `ethicsScore` / `hedonismScore` –
  placeholder-skårer per ingrediens.
- `scoreRecipe` – placeholder-skårer på oppskriftsnivå (tar inn grunndata, ikke ferdige skårer).
- `FORMULA_VERSIONS` – versjonerte formel-identifikatorer (alle `…-placeholder` i v1).
- **Masseberegning** (`mass.ts`) – tetthetsbasert volum→masse-konvertering (se under).

## Masseberegning (volum → masse)

Et lite, **forklarbart** hjelpelag som gjør en oppskriftslinjes kanoniske mengde (g/ml) om til
masse i gram. Dette er et byggesteg for senere masse-vektet aggregering (f.eks. helse/miljø), ikke
en skår i seg selv. Det henter ingen data og endrer ingen database.

```ts
import { resolveIngredientMassGrams, estimateRecipeTotalMassGrams } from "@etisk-mat/scoring";

const r = resolveIngredientMassGrams(recipeLine, ingredient);
// { ingredientId, ok: true, grams: 206, assumptions: ["Volum→masse: 200 ml × 1.03 g/ml."] }
```

Regler:

- kanonisk enhet `g` → returnerer `canonicalQuantity` direkte.
- kanonisk enhet `ml` + `Ingredient.densityGramPerMl` → `canonicalQuantity * densityGramPerMl`.
- kanonisk enhet `ml` uten tetthet → `{ ok: false, reason: "missing_density" }` (kaster ikke).
- ukjent ingrediens ved oppslag → `{ ok: false, reason: "missing_ingredient" }`.

Funksjonene returnerer **strukturerte** resultater (`IngredientMassResult` / `RecipeMassEstimate`)
med `ok`, `grams?`, `reason?` og `assumptions[]` – ikke bare et tall – slik at en senere skåring kan
forklare når og hvorfor masse ikke kunne fastsettes. `estimateRecipeTotalMassGrams` gir en delsum og
`ok: false` når minst én linje mangler tetthet/ingrediens.

**`stk`:** en `stk`-linje er allerede løst til kanonisk g/ml ved oppskriftsbygging (standardvekt
`gramPerPiece` eller eksplisitt `canonicalQuantity`, ADR 0006), så den konsumeres via
`canonicalUnit`/`canonicalQuantity` som alle andre. Ingen egen `stk`-håndtering her.

### Provenance-krav

`densityGramPerMl` er et faktatall. **Før** en tetthetsbasert masse brukes i en PUBLISERT skår, bør
verdien ha `AttributeProvenance` (kilde/bevis + confidence). Dette laget innfører ingen ny
provenance-logikk og håndhever det ikke – en publiseringsflyt må sjekke det. Se
`docs/scoring/principles.md` og ADR 0007.
