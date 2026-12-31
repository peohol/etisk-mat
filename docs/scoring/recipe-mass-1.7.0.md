# Massen til en oppskriftslinje (recipe-mass@1.7.0)

Massen er et faktatall i gram, ikke en skår. 1.7.0 bruker USDA som reserve når Matvaretabellen og FAO mangler vekten, og
egen vekt for varianter som bakepotet og makaroni ([ADR 20261231-d6v7](../adr/20261231-d6v7-usda-som-reserve-for-vekt.md)).
Resten er uendret fra [1.6.0](recipe-mass-1.6.0.md). Koblingene står i
[`packages/matvaretabellen/src/reserveWeights.ts`](../../packages/matvaretabellen/src/reserveWeights.ts), og valget for hver
linje i [`packages/domain/src/variantWeight.ts`](../../packages/domain/src/variantWeight.ts).

## Regelen

1. Vekten hentes fra Matvaretabellen, så FAO, så USDA, så et lån fra en annen vare. Den første som har tallet, gjelder.
2. Sier oppskriften «liten», brukes USDAs vekt av en liten vare, når den er lavere enn den vanlige vekten.
3. Nevner linjens merknad eller kildelinje nettopp én variant med hele ord, brukes variantens vekt og størrelser. Uten
   ordet gjelder den vanlige varen.

| Vare | Vekt | Kilde |
|---|---|---|
| Liten løk | 70 g | USDA 170000 «Onions, raw», 1 small |
| Liten agurk | 158 g (uten skall) | USDA 169225 «Cucumber, peeled, raw», 1 small |
| Hakket tomat | 180 g per cup (0,7608 g/ml) | USDA 170457 «Tomatoes, red, ripe, raw», 1 cup chopped or sliced |
| Bakepotet | 170, 213 og 369 g (liten, middels, stor) | USDA 170027 «Potatoes, russet, flesh and skin, raw» |
| Makaroni | 0,39 g/ml | FAO/INFOODS «Pasta, short macaroni style, raw» |

## Eksempler, regnet for hånd

    1 small onion            = 70 g            (før 160 g)
    2 large baking potatoes  = 2 × 369 = 738 g (før 200 g)
    2 small cucumbers        = 2 × 158 = 316 g (før 650 g)
    2 cups chopped tomato    = 473 ÷ 236,588 × 180 = 360 g (før 260 g)
    1 cup elbow macaroni     = 237 × 0,39 = 92 g (før 83 g)

## Usikkerhet

USDA måler amerikanske varer, og størrelsene varierer. Sikkerheten er 0,7, mot 0,85 for Matvaretabellen. Når en amerikansk
oppskrift ikke oppgir størrelsen på en potet, brukes fortsatt Matvaretabellens 55 g, som trolig er lavt.

## Versjoner

- **1.7.0 (31.12.2026):** USDA som reserve for vekt, og egen vekt for varianter.
- **1.6.0 (28.12.2026):** ris og pasta målt ferdig kokt regnes om til tørr vekt.
- **1.5.0 (28.12.2026):** det som er blandet i strøet, følger strøet.
- **1.4.0 (28.12.2026):** store og små stykker får kildens vekt for størrelsen.
- **1.3.0 (28.12.2026):** væsken i hermetikk trekkes fra.
- **1.2.0 (28.12.2026):** bare panering som fester seg, regnes med.
- **1.1.0 (28.12.2026):** vekt oppgitt med bein eller skall regnes om.
- **1.0.0:** oppgitt masse uten korreksjon.
