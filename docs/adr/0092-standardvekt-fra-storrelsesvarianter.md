# ADR 0092: Standardvekt per stykk fra Matvaretabellens størrelsesvarianter

Status: akseptert
Dato: 2026-06-16

## Kontekst

`resolvePortionMassFacts` (ADR 0060) utleder `gramPerPiece` (standardvekt per stykk) fra
Matvaretabellens porsjonsdata, slik at `stk`-ingredienser kan regnes om til gram (masselaget,
masse-dekningsgaten ADR 0089/0091). Den opprinnelige regelen krevde **nøyaktig én** porsjon med
`portionName === "stk"`.

Capstone-kjøringen (5 Wikibooks-frø) avdekket at dette var for strengt: ekte oppskrifter ble parkert
fordi avokado og lime ikke fikk masse, selv om Matvaretabellen **har** stykkvekter for dem. Årsaken
var navngivningen i kilden:

- **Avokado** oppgis som «1 stk (liten) 130 g» og «1 stk (stor) 220 g» – `portionName` er «stk (liten)»/
  «stk (stor)», ikke «stk». Begge ble dermed filtrert bort.
- **Lime** har to «stk»-rader (65 g helt + 17 g delstykk) i tillegg til «skive»/«båt» – `length === 1`
  slo derfor ikke til.
- **Potet** har «stk (liten/middels/stor)» – ingen ren «stk».

Codex P2-vakta fra ADR 0060 er fortsatt gyldig: `portionUnit === "stk"` alene er IKKE nok, fordi
Matvaretabellen bruker «stk»-enheten også for «spiseskje», «teskje», «glass», «fedd», «skive», «båt»,
«beger», «boks», «porsjon». En skje-/glassvekt må aldri bli gram-per-stykk.

## Beslutning

`resolvePortionMassFacts` filtrerer nå hele tellbare stykker på at **`portionName` starter med ordet
«stk»** (`^stk\b`). Det dekker både «stk» og størrelsesvariantene «stk (liten/middels/stor)», men
slipper fortsatt ikke gjennom skje/glass/fedd/skive/båt/porsjon (egne navn).

Når flere hele-stykk-porsjoner finnes, velges ÉN representativ standardvekt
(`representativePieceWeight`):

1. finnes «middels» → bruk den (den typiske størrelsen),
2. ellers finnes både «liten» og «stor» → bruk midtpunktet (typisk mellomstørrelse),
3. ellers → bruk det **største** hele-stykk-målet (selve den hele varen; mindre «stk»-mål er delstykker).

Verdiene kommer rett fra Matvaretabellens porsjonsdata og er fortsatt kildebelagte
(`EvidenceItem` + `AttributeProvenance` mot Matvaretabellen) – kun **valget mellom** dem er vår regel,
og det dokumenteres her. Utfall på dagens snapshot: avokado 175 g (midtpunkt 130/220), lime 65 g
(største hele stykk), potet 55 g (middels), løk 160 g / gulrot 80 g / hvitløk 45 g (uendret).

## Konsekvenser

- `stk`-varer med størrelsesvarianter (avokado, potet, …) og duplikate «stk»-mål (lime) får nå masse,
  så fullstendighets-gaten slutter å parkere dem på «mangler masse».
- Regelen er en **tilnærming** (én vekt for en vare som finnes i flere størrelser). Når en oppskrift
  trenger en annen standardvekt, kan den overstyres eksplisitt per ingrediens (`gramPerPiece`/
  `canonicalQuantity`) – det er nettopp den typen kuratering admin-utfyllingen skal dekke.
- Codex P2-invarianten holder: skje-/glass-/fedd-mål blir aldri gram-per-stykk (egne `portionName`).

## Tillegg 28.12.2026: størrelsen oppskriften oppgir (#918)

Sier kildelinjen eller notatet at stykket er stort eller lite, brukes kildens mål for den størrelsen når matvaren har
det («2 large baking potatoes» = 2 × 100 g). Størrelsene ligger på ingrediensen som `gramPerPieceBySize`, med kilde, og
velges bare i `gramPerPieceFor`. Uten et slikt ord eller et slikt mål gjelder reglene over. Se
[recipe-mass@1.4.0](../scoring/recipe-mass-1.4.0.md).
