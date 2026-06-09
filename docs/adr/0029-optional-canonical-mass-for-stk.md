# ADR 0029: Valgfri kanonisk masse for `stk`-linjer (telte/ikke-omregnelige mengder)

- Status: Akseptert
- Dato: 2026-06-09
- Relatert: ADR 0006 (`stk` som visningsenhet + mengdekonsistens), ADR 0015 (recipes-persistens),
  ADR 0022 (attributt-provenance for skåring), `docs/product/natural-and-count-quantities.md`

## Kontekst

Mange oppskrifter oppgir ingredienser i stykk: «3 egg», «2 bananer», «frø fra 3 kardemommekapsler».
ADR 0006 innførte `stk` som visningsenhet, men **krevde** likevel at hver `RecipeIngredient` oppga en
kanonisk masse (`canonicalQuantity` + `canonicalUnit` i g/ml). For deterministiske visningsenheter
(g/ml/ts/ss) er den kanoniske mengden utledbar og verifiseres mot `displayToCanonical`. For `stk`
finnes derimot ingen deterministisk omregning – den måtte oppgis eksplisitt.

Det skaper to problemer (jf. produktnotatet):

1. **Unaturlig visning og tvungen omregning.** Brukeren håndterer «3 egg», ikke «180 g egg».
2. **Noen mengder har ingen meningsfull standardvekt.** «Frø fra 3 kardemommekapsler» kan ikke gis en
   troverdig kanonisk masse.

## Beslutning

Gjør `canonicalQuantity` og `canonicalUnit` **valgfrie på `RecipeIngredient`**, men kun for `stk`:

- **Deterministiske visningsenheter (g/ml/ts/ss):** kanonisk mengde + enhet er fortsatt **påkrevd** og
  må stemme med `displayToCanonical` (uendret invariant fra ADR 0006).
- **`stk`:** kanonisk mengde + enhet er **valgfrie**. Oppgis de, må de oppgis **sammen** (begge eller
  ingen), og `canonicalUnit` er `g`/`ml` som før. Uten kanonisk masse er linjen en ren *telt* mengde.

Konsekvenser for de andre lagene:

- **Skåring/masse (`mass.ts`):** en `stk`-linje uten kanonisk masse gir et nytt, ikke-kastende resultat
  `reason: "missing_canonical_mass"` (ingen massebidrag). Aggregeringene (`resolveRecipeMassLines` m.fl.)
  degraderer allerede grasiøst – linjen listes som uløst, resten summeres.
- **Provenance-/publiserbarhetsgate (`provenanceCoverage.ts`):** en `stk`-linje uten kanonisk masse har
  **ingen masse-faktatall**, og krever derfor ingen `AttributeProvenance`. Den blokkerer ikke
  masse-publiserbarhet (men bidrar heller ikke med masse til publiserte masse-baserte skårer).
- **Persistens (`recipe_ingredients`):** `canonical_quantity`/`canonical_unit` gjøres `nullable`, med en
  CHECK som speiler domeneinvarianten: mengde + enhet oppgis samlet, OG kun `display_unit = 'stk'` får
  utelate kanonisk masse (deterministiske enheter må ha den). Slik kan ikke en RPC/direkte SQL-skriving
  lagre en g/ml-linje uten masse som domenet ville avvist.

## Visning

`stk` beholdes i brukerflaten («3 egg»), ikke konvertert til masse. Kanonisk masse er et **internt**
beregningsgrunnlag for skåring/aggregering, ikke noe brukeren skal forholde seg til for telte råvarer.

## Bevisst utenfor denne ADR-en

- **Sammensatte/kvalifiserte mengder** («frø fra 3 kardemommekapsler» som «3 stk kardemommekapsel» +
  `note: "bruk frøene"`, eller en egen «fri mengde»-representasjon). Dette er et eget designvalg
  (produktnotatet, punkt 3) og tas senere.
- **Kildebelagte standardvekter** (`gramPerPiece` med `AttributeProvenance`) der vi *ønsker* masse for
  telte råvarer – mekanismen finnes alt (ADR 0007/0022); denne ADR-en tvinger den bare ikke.
