# ADR 0006: `stk` som visningsenhet og mengdekonsistens

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

Ekte oppskrifter teller ofte ingredienser i stykk («2 egg», «1 løk»). Første
versjon tillot bare `g`, `ml`, `ts`, `ss`, noe som tvang stykktelling om til gram
(unaturlig og feilutsatt – påpekt i tidligere gjennomgang). Samtidig er det et
ikke-forhandlelig prinsipp at all intern beregning skjer på kanoniske enheter
(g/ml).

## Beslutning

Innfør **`stk`** som tillatt `displayUnit`. Kanoniske enheter forblir `g`/`ml`.

For `stk` finnes ingen universell omregning; den krever et **sporbart** grunnlag:

- ingrediensspesifikk standardvekt `gramPerPiece` (lagt til på `Ingredient`), eller
- eksplisitt oppgitt `canonicalQuantity` på oppskriftingrediensen.

`displayToCanonical` regner `stk` om til gram når `gramPerPiece` er oppgitt, og
kaster ellers en feil (i stedet for å gjette).

### Mengdekonsistens

`RecipeIngredient` validerer nå at oppgitt kanonisk mengde/enhet stemmer med
visningsmengden **når et deterministisk grunnlag finnes** (`g`/`ml`/`ts`/`ss`).
For `stk` finnes ikke grunnlaget i `RecipeIngredient` alene, så konsistensen
valideres ikke der – men kanonisk mengde må fortsatt oppgis (g/ml). Dette er et
foreløpig valideringsmønster som kan utvides når full omregningsdata finnes;
ingen full omregningsmotor bygges nå.

## Konsekvenser

- Oppskrifter kan representere stykktelling naturtro, uten å bryte det kanoniske
  beregningsprinsippet.
- `gramPerPiece` er et faktatall som bør ha kilde – håndteres via
  `AttributeProvenance` (ADR 0007).
- Begrensning: `stk`-konsistens kan ikke verifiseres på skjemanivå (avhenger av
  ingrediensdata). Dokumentert og akseptert i v1.
- CLAUDE.md (prinsipp om enheter) er oppdatert til å inkludere `stk`.

## Alternativer vurdert

- **Beholde kun g/ml/ts/ss:** forkastet – unaturlig for telte ingredienser.
- **Auto-omregne `stk` i skjemaet:** forkastet – krever ingrediensdata som ikke
  finnes i `RecipeIngredient`.
