# @etisk-mat/scoring

Versjonerte skåringsfunksjoner og forklarbare beregningshjelpere.

> **Status:** Formlene implementerer den **godkjente metodikken** (ADR 0032–0037), versjonert som
> `*@1.0.0`. De interne avbildningene er foreløpige og kalibrerbare; all output bærer confidence,
> forklaring og forbehold. Skårer uten kildebelagte `EvidenceItem` finnes ikke – manglende data gir
> lav/ingen confidence, aldri oppdiktede tall. Se `docs/scoring/principles.md`.

## Innhold

- `healthScoreV1` – ingrediens-helse (`health@1.0.0`): fem vektede delskårer (30/25/15/10/20).
  Se `docs/scoring/health-1.0.0.md` / ADR 0032.
- `environmentScoreV1` – ingrediens-miljø (`environment@1.0.0`): sju vektede delskårer med
  scenariohåndtering (konservativt estimat, samsvar i confidence). Se
  `docs/scoring/environment-1.0.0.md` / ADR 0033.
- `welfareScoreV1` – dyrevelferd på INGREDIENSNIVÅ (`welfare@1.0.0`): Welfare Quality-struktur
  (15/20/30/20/15), `not_applicable` for planter, streng lav-antakelse for fisk, kritiske velferdsflagg.
  Se `docs/scoring/welfare-1.0.0.md` / ADR 0034.
- `ethicsScoreV1` – etikk på INGREDIENSNIVÅ (`ethics@1.0.0`): vektet geometrisk middel (0.30/0.35/0.35;
  0.50/0.50 uten velferd) med cap-/veto-regler. Se `docs/scoring/ethics-1.0.0.md` / ADR 0035.
- `recipeScoresV2` – rettens skårer: helse (`health-recipe@1.3.0`) + miljø (`environment-recipe@1.1.0`)
  UENDRET; dyrevelferd (`welfare-recipe@2.1.0`) er et KALORIVEKTET potensmiddel (plantebasert rett → 100)
  og etikk (`ethics-recipe@2.0.0`) bruker den FELLES formelen 0,30/0,35/0,35 for alle oppskrifter. Se
  `docs/scoring/recipe-aggregation-2.0.0.md` / ADR 0175. Mangler en ingrediens velferdsdata, regnes retten
  uten den eller med lånt skår; valgene står i `welfarePolicy.ts` (`docs/scoring/welfare-recipe-2.1.0.md`).
- `FORMULA_VERSIONS` – versjonerte formel-identifikatorer. Pensjonerte versjoner (placeholder-skårene
  og de heuristiske `health@0.x`) er fjernet fra koden; dokumentasjonen står som historikk.
- **Masseberegning** (`mass.ts`) – tetthetsbasert volum→masse-konvertering (se under).
- **Faktabaserte per-porsjon-aggregeringer** (næring/miljø/pris) og **provenance-/kildegate** med
  etisk veto-støtte (se under).

## Per-porsjon-næringsmengder (faktabasert, ingen skår)

`estimateRecipeNutrientsPerServing({ recipe, ingredientsById, evidenceByIngredientId })` summerer
konkrete næringsmengder (gram) per porsjon – **ikke** en normalisert skår, ingen `Score`, ingen
`basis = per_serving`, ingen terskler (se ADR 0021, strategi C):

```
bidragᵢ = (massGramsᵢ / 100) × evidenceValueᵢ     // per næringsstoff, per ingrediens
per porsjon = Σ bidrag / recipe.servings
```

Bruker masselaget for gram og `EvidenceItem` per 100 g (`dimension: "health"`, `valueBasis:
"per_100g"`). **Kjernesettet** (`g_fiber`/`g_protein`/`g_salt`/`g_sugar`/`g_saturated_fat`) avgjør
`complete`; de **supplerende** makroene `g_fat`/`g_carbohydrate` rapporteres når bevis finnes, men
kreves ikke for `complete` (og gir ingen «mangler bevis»-caveat når de er fraværende). **Energi**
(`kcal`/`kJ`) summeres i et eget felt `energyPerServing` (ikke gram), og påvirker heller ikke
`complete`. Kaster aldri: manglende
masse senker `massCoverage` og listes i `unresolvedMassLines`; manglende bevis gir lavere
`contributingLines`/`complete` per næringsstoff. Ufullstendig grunnlag merkes som delsum i `caveats`.

## Per-porsjon-miljømengder (faktabasert, ingen skår)

`estimateRecipeEnvironmentPerServing({ recipe, ingredientsById, evidenceByIngredientId })` er
miljø-motstykket til næringsfunksjonen over: den summerer konkrete miljømengder per porsjon –
**ikke** en normalisert skår, ingen `Score`, ingen terskler.

```
bidragᵢ = massGramsᵢ × (evidenceValueᵢ / divisor)   // divisor = 100 (per_100g) eller 1000 (per_kg)
per porsjon = Σ bidrag / recipe.servings
```

Bruker masselaget (`resolveRecipeIngredientMasses`) for gram og `EvidenceItem` med
`dimension: "environment"` for indikatorene `kg_co2e`/`l_water`/`m2_land`. Til forskjell fra
næringsfunksjonen støttes både `valueBasis: "per_100g"` og `"per_kg"` (miljødata oppgis typisk per kg);
andre basiser hoppes over. Samme robusthet: manglende masse/bevis gir delsummer, lavere dekning og
forklarende `caveats` i stedet for å kaste. **Foreløpig, ikke validert.**

## Per-porsjon-kostnad (faktabasert, ingen skår)

`estimateRecipePricePerServing({ recipe, ingredientsById, evidenceByIngredientId })` summerer konkret
kostnad (NOK) per porsjon fra `EvidenceItem` med `dimension: "price"`, `valueUnit: "nok"` – **ikke** en
normalisert prisskår.

```
bidragᵢ = massGramsᵢ × (nokVerdiᵢ / divisor)   // divisor = 100 (per_100g) eller 1000 (per_kg)
per porsjon = Σ bidrag / recipe.servings
```

Bare **masse-baserte** priser (`per_100g`/`per_kg`) håndteres; per-stk/absolutt pris kombineres ikke
via masse og hoppes over. `price` er `undefined` hvis ingen linje hadde prisbevis. Samme robusthet og
delsum-/`caveats`-mønster som de andre faktabaserte aggregeringene. **Foreløpig, ikke validert.**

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

`resolveRecipeMassLines(recipe, ingredientsById)` deler linjene i `resolvedMassLines` (med gram) og
`unresolvedMassLines` (med `reason`), pluss aggregater (`totalLines`/`resolvedLines`/
`totalResolvedMassGrams`). Dette er den **delte byggesteinen** de faktabaserte per-porsjon-
aggregeringene (`estimateRecipeNutrientsPerServing`, `estimateRecipeEnvironmentPerServing`) bruker for
massegrunnlaget, slik at masseoppløsningen finnes ett sted.

**`stk`:** en `stk`-linje er allerede løst til kanonisk g/ml ved oppskriftsbygging (standardvekt
`gramPerPiece` eller eksplisitt `canonicalQuantity`, ADR 0006), så den konsumeres via
`canonicalUnit`/`canonicalQuantity` som alle andre. Ingen egen `stk`-håndtering her.

### Provenance-krav

`densityGramPerMl` og `gramPerPiece` er faktatall (bare skalarer uten egen kilde). **Før** en
tetthetsbasert masse eller `stk`-omregning brukes i en PUBLISERT skår/mengde, bør verdien ha
`AttributeProvenance` (kilde/bevis + confidence). En `stk`-linje løst via eksplisitt
`canonicalQuantity` (uten `gramPerPiece`, ADR 0006) har en asserted, uvalidert kanonisk mengde: med
`canonicalUnit: "g"` en grammasse som selv må dekkes av provenance, med `canonicalUnit: "ml"` et volum
som krever `densityGramPerMl`-provenance – ellers ikke-publiserbar. Næringsverdier fra `EvidenceItem`
bærer allerede kilde, men bør komme fra en **godkjent** kilde før publisering.

Skåringsfunksjonene her er bevisst **provenance-agnostiske** – de beregner på tilgjengelige data og
håndhever ingen provenance. Et eget publiseringslag skal senere kreve dekning og gate publisering
(manglende provenance blokkerer publisering eller holder output som `isExampleData`/lav confidence).
Plan og krav: `docs/scoring/principles.md`, ADR 0022 (bygger på ADR 0007).

## Provenance-dekning for masse-faktatall (`assessMassProvenanceCoverage`, ADR 0022)

`assessMassProvenanceCoverage({ recipe, ingredientsById, attributeProvenance })` er en **ren,
forklarbar** sjekk (kaster ikke) som svarer på «har hvert masse-bestemmende faktatall en
`AttributeProvenance`-post?» og utleder et `publishable`-flagg. Den HÅNDHEVER ingenting – den er
byggesteinen et senere publiseringslag bruker for å gate publisering.

Per oppskriftslinje utledes kravet fra enhetene (jf. `mass.ts` og ADR 0006):

| Linje | Krever provenance for |
| --- | --- |
| kanonisk `g` fra `g`-visning | ingenting (direkte måling) |
| kanonisk `ml` | `densityGramPerMl` (ingrediens) |
| `stk`→`g` | `gramPerPiece` **eller** eksplisitt linje-`canonicalQuantity` |
| `stk`→`ml` | `densityGramPerMl` **og** eksplisitt linje-`canonicalQuantity` (volum) |

Linje-`canonicalQuantity` kobles som `AttributeProvenance` med `subjectType: "recipe"`,
`subjectId: recipe.id` og `attribute: recipeLineCanonicalQuantityAttribute(index)` (=
`ingredients[<index>].canonicalQuantity`). Resultatet er strukturert: `perLine` (med `requiredFacts`
og `covered`), `uncovered`, dekningstall og `publishable` (true bare når alle påkrevde masse-faktatall
er dekket og ingen ingrediens mangler).

Et faktatall regnes som dekket bare når **både** verdien finnes (mass-laget kan ikke regne uten –
f.eks. `ingredient.densityGramPerMl` for en `ml`-linje) **og** det finnes en `AttributeProvenance`-post.
Bærer posten selv en `value`, må den dessuten stemme med entitetsverdien (value-konsistens innenfor en
liten toleranse). En post uten verdi, eller med feil verdi, gir altså ikke publiserbarhet (unngår
falsk positiv).

**Avgrensning (v1):** kun masse-faktatall. Kildegodkjenning av bevisverdier dekkes av
`assessEvidenceSourceApproval` (under). Confidence-terskel sjekkes ikke.

## Kildegodkjenning for bevis (`assessEvidenceSourceApproval`, ADR 0022)

`assessEvidenceSourceApproval({ evidence, sourceRecordsById, requiredDimension })` er en **ren,
forklarbar** sjekk (kaster ikke) som svarer på «er hvert bevis underbygget av en GODKJENT kilde for
dimensjonen?» og utleder et `publishable`-flagg. Komplementerer massehjelperen: massehjelperen gater
de masse-bestemmende faktatallene, denne gater at selve bevisverdiene (f.eks. næringstall) kommer fra
en kilde som er vurdert og tillatt brukt.

Et bevis er godkjent når `source.sourceRecordId` peker på en `SourceRecord` som (1) finnes, (2) har
`approvalStatus === "approved"`, (3) har `allowedUse === "full"` (en `approved` kilde kan fortsatt være
`reference_only`, som ikke tillater å reprodusere verdien i publisert output), og (4) har
`requiredDimension` blant `allowedForDimensions`. `perEvidence`/`unapproved` bærer en `reason` (f.eks.
`not_approved`, `use_not_permitted`, `dimension_not_allowed`).

Kalleren oppgir `requiredDimension` (`SourceDimension`, f.eks. `"nutrition"`) fordi
`EvidenceItem.dimension` (`ScoreDimension`) og `SourceRecord.allowedForDimensions` (`SourceDimension`)
er ulike vokabularer. Ingen confidence-terskel her.

## Samlet provenance-/kildegate (`assessRecipePublishability`, ADR 0022)

`assessRecipePublishability({ recipe, ingredientsById, attributeProvenance, evidence, evidenceById, sourceMetadataById, sourceRecordsById, requiredDimension })`
komponerer de to sjekkene over til ETT svar: `publishable` er `true` bare når **både**
`assessMassProvenanceCoverage` (masse-faktatall) **og** `assessEvidenceSourceApproval` (de publiserte
bevisverdienes kilder) er publiserbare. Delresultatene returneres som `massProvenance` og
`sourceApproval`, og `caveats` samler blokkeringene. Ren sjekk, kaster ikke.

**Kildene bak masse-provenance gates også.** En masse-`AttributeProvenance` (f.eks. for
`densityGramPerMl`/`gramPerPiece`) regnes bare som dekkende hvis MINST én kilde bak den er
publiserbar (`approved` + `allowedUse = full`). `AttributeProvenance.sourceIds` er kilde-**snapshot**-id-er
(jf. persistert kontrakt `attribute_provenance_sources.source_snapshot_id`) → `SourceMetadata` via
`sourceMetadataById` → `sourceRecordId`; `evidenceIds` → `EvidenceItem` via `evidenceById` →
`source.sourceRecordId`. Begge ender i en `SourceRecord`. Dimensjonen sjekkes IKKE for masse-faktatall
(ingen ren `SourceDimension` for fysiske mål); rettighetene må likevel være avklart. Dette lukker
hullet der en provenance-post med ubelagt kilde ellers kunne gjort en `ml`/`stk`-linje publiserbar.

**Dette er provenance-/kildegaten, ikke livssyklusporten.** Den endelige publiseringsporten
(`status` / `isExampleData`, håndhevet i domeneskjemaet) er separat og må også passeres. Kalleren
oppgir `evidence` (bevisene hvis verdier faktisk publiseres). Ingen confidence-terskel.
