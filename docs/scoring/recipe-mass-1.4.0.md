# Massen til en oppskriftslinje (recipe-mass@1.4.0)

Massen er et faktatall i gram, ikke en skår. 1.4.0 legger til størrelsen på hele stykker. Resten er uendret fra
[1.3.0](recipe-mass-1.3.0.md). Regelen er `gramPerPieceFor` i
[`packages/domain/src/pieceSize.ts`](../../packages/domain/src/pieceSize.ts), og skår, pris, agent-API, redigering og
visning bruker den.

## Formel

    hele stykker uten oppgitt vekt = antall × vekt per stykk

Vekten per stykk er Matvaretabellens mål «stk (stor)» eller «stk (liten)» når oppskriften sier at stykket er stort eller
lite, og matvaren har målet. Ellers er den standardvekten
([ADR 0092](../adr/0092-standardvekt-fra-storrelsesvarianter.md)), som før.

- Notatet på linjen går foran kildelinjen, fordi det er det leseren ser.
- «Middels store» og «små til middels» gir standardvekten.
- Ordet må gjelde selve varen: «i store terninger» og «2 large bags» teller ikke.
- Er vekten alt oppgitt på linjen, gjelder den.

## Eksempler, regnet for hånd

    2 store bakepoteter: 2 × 100 = 200 g   (1.3.0: 2 × 55 = 110 g)
    3 poteter:           3 × 55  = 165 g   (uendret)
    1 liten løk:         1 × 160 = 160 g   (uendret, kilden har bare ett mål)

## Usikkerhet

- I dag har potet (30 og 100 g), avokado (130 og 220 g) og oliven (3 og 7 g) egne mål. For andre varer blir vekten av
  store og små stykker fortsatt omtrentlig.
- En bakepotet er trolig tyngre enn 100 g, men det er det største målet kilden har.

## Versjoner

- **[1.5.0](recipe-mass-1.5.0.md) (28.12.2026):** det som er blandet i strøet, følger strøet.
- **1.4.0 (28.12.2026):** store og små stykker får kildens vekt for størrelsen.
- **1.3.0 (28.12.2026):** væsken i hermetikk trekkes fra.
- **1.2.0 (28.12.2026):** bare panering som fester seg, regnes med.
- **1.1.0 (28.12.2026):** vekt oppgitt med bein eller skall regnes om.
- **1.0.0:** oppgitt masse uten korreksjon.
