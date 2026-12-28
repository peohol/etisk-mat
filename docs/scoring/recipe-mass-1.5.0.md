# Massen til en oppskriftslinje (recipe-mass@1.5.0)

Massen er et faktatall i gram, ikke en skår. 1.5.0 regner olje og annet som er blandet i strøet, med samme andel som
strøet ([#919](https://github.com/peohol/etisk-mat/issues/919)). Resten er uendret fra [1.4.0](recipe-mass-1.4.0.md).
Regelen er `coatingFractions` i [`packages/domain/src/coating.ts`](../../packages/domain/src/coating.ts), og
grunnlaget for andelene står i [1.2.0](recipe-mass-1.2.0.md).

## Formel

| Linjen                               | Andel av linjen                              |
| ------------------------------------ | -------------------------------------------- |
| Strø på fisk                         | fisk × 0,23 ÷ strø (0,18 når det er mel under) |
| Olje, salt og annet blandet i strøet | samme andel som strøet                       |

- «Strø» i nevneren er strøet uten det som er blandet inn, slik som for mel. Kildens 23 g gjelder tørt strø.
- Bare det som ifølge stegene blandes i strøet, får rollen (`crumb_mix`). To agenter avgjør det. Olje på fisken, i pannen
  eller i formen teller som før, og det samme gjør all olje uten rollen.
- For annen mat enn fisk mangler kilden fortsatt, så der teller alt.
- Prisen regnes av alt oppskriften oppgir.

## Eksempel, regnet for hånd

Lysing: 200 g fisk, 130 g strø (brødsmuler, urter og pinjekjerner) og 27 g olje blandet i strøet.

    strø: 200 × 0,23 = 46 g, altså 46 ÷ 130 = 0,354 av strøet
    olje: 27 × 0,354 = 9,6 g   (1.4.0: 27 g)

## Usikkerhet

Vi har ingen kilde for hvor mye av oljen som følger strøet. Regelen antar at blandingen er jevn. Noe olje kan bli igjen i
formen, og fuktig strø kan feste seg bedre enn tørt.

## Versjoner

- **[1.6.0](recipe-mass-1.6.0.md) (28.12.2026):** ris og pasta målt ferdig kokt regnes om til tørr vekt.
- **1.5.0 (28.12.2026):** det som er blandet i strøet, følger strøet.
- **1.4.0 (28.12.2026):** store og små stykker får kildens vekt for størrelsen.
- **1.3.0 (28.12.2026):** væsken i hermetikk trekkes fra.
- **1.2.0 (28.12.2026):** bare panering som fester seg, regnes med.
- **1.1.0 (28.12.2026):** vekt oppgitt med bein eller skall regnes om.
- **1.0.0:** oppgitt masse uten korreksjon.
