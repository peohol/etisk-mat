# Pris per porsjon (recipe-price@1.2.0)

Prisen er et faktatall i kroner, ikke en skår. Formelen for linjepris, spiselig andel, typisk spenn og
dekning er uendret fra [1.1.0](recipe-price-1.1.0.md). 1.2.0 bestemmer hvilken kilopris formelen får når
butikkprisen er gammel ([ADR 20261226-8ene](../adr/20261226-8ene-gamle-butikkpriser-justeres-med-ssbs-prisindeks.md)).

Koden er `priceAge` i [`packages/domain/src/priceAge.ts`](../../packages/domain/src/priceAge.ts) og
`applyPriceAge` i
[`packages/public-data/src/kassalapp/priceAdjustment.ts`](../../packages/public-data/src/kassalapp/priceAdjustment.ts).

## Regel

| Butikkprisens alder | Prisen vi regner med | Vises som |
| --- | --- | --- |
| Høyst 90 døgn | butikkprisen | butikkpris med dato |
| Over 90 døgn, høyst tre år | butikkprisen × prisutviklingen i varegruppen | «anslått», med datoen for butikkprisen |
| Over tre år | ingen | varen mangler pris |
| Ukjent dato | butikkprisen uendret | forbehold om at prisen kan være gammel |

    anslått kr/kg = butikkprisen × indeksen siste hele måned ÷ indeksen måneden prisen gjaldt

Indeksen er SSBs konsumprisindeks, tabell 14700 (2025 = 100), for varegruppen nærmest butikkvaren. «Siste hele
måned» er den siste måneden SSB har tall for, før måneden vi regner i. Mangler gruppen tall så langt tilbake
som prisen, brukes gruppen over i SSBs inndeling.

Prisen er kjent for hovedvaren, men for de andre varene i «typisk spenn» er datoen ikke lagret. En ende som er
hovedvaren selv, følger hovedprisen. For de andre endene brukes det av butikkprisen og den justerte prisen
som gir videst spenn. Prisen rundes til to desimaler før spiselig andel.

Et anslag har confidence 0,35, mot 0,5 for en fersk butikkpris: indeksen gjelder en hel varegruppe, ikke varen.

Eksempel: tomat, 59,90 kr/kg 19.8.2026. Indeksen for «Tomater» var 106,7 i august og 111,1 i november 2026.
59,90 × 111,1 ÷ 106,7 = 62,37 kr/kg.

## Svakhet

Anslaget er en reserve. For ferske grønnsaker og frukt er det svakt, fordi prisene følger sesong og tilbud og
varene i samme gruppe utvikler seg ulikt. Kunnskap prøvde anslagene fra august mot faktiske priser for samme vare
og kjede 24.–26.12.2026 ([#730](https://github.com/peohol/etisk-mat/issues/730#issuecomment-8090039472)):

| Vare | Butikkpris august | Anslag | Faktisk pris |
| --- | ---: | ---: | ---: |
| Banan | 24,90 | 26,20 | 26,90 |
| Søtpotet | 36,90 | 34,79 | 36,90 |
| Vannmelon | 24,90 | 26,13 | 32,90 |
| Hodekål | 29,90 | 29,93 | 14,90 |
| Kålrot | 41,90 | 30,10 | 9,90 |
| Pastinakk | 109,00 | 78,30 | 119,00 |
| Paprika, rød | 74,89 | 75,42 | 109,00 |
| Paprika, grønn | 89,00 | 89,63 | 119,00 |

En fersk butikkpris går derfor alltid foran, og gamle priser står på lista over priser som bør fornyes.

## Gruppekoblingen

Koblingen fra ingrediens til varegruppe ligger i
[`packages/public-data/src/ssb/ingredientGroups.ts`](../../packages/public-data/src/ssb/ingredientGroups.ts)
med egen versjon (`SSB_GROUP_MAPPING_VERSION`). En test låser innholdet til versjonen. Ingredienser uten egen
kobling følger gruppen for kategorien sin.

- **1.0.0 (26.12.2026):** første versjon, gjennomgått av Kunnskap. Havregryn følger «Frokostkorn». Alle varer
  følger nærmeste gruppe, også der gruppen svinger mye gjennom året (rotgrønnsaker, melon). Å bytte til en
  bredere gruppe da ble vurdert, men ga ikke bedre treff mot ferske priser.
- **1.1.0 (26.12.2026):** fersk mozzarella har fått egen kobling, «Ost og osteprodukter», som mozzarella (#802). Ingen
  andre koblinger er endret.
- **1.2.0 (28.12.2026):** kalvekjøtt har fått egen kobling, «Storfe- og kalvekjøtt», som oksekjøtt (#951). 414 kr/kg fra
  september 2025 blir 419,63 kr/kg, ikke 445,97. Ingen andre koblinger er endret.
- **1.3.0 (29.12.2026):** 42 varer som fulgte gruppen for kategorien sin, har fått egen kobling, valgt av Kunnskap
  (#951). I dag endrer det bare hvitvin, som følger «Vin fra druer»: 186,53 kr/kg fra mai blir 186,35 kr/kg, ikke
  190,00. Vinen vår er alkoholfri. At den hører til den gruppen, er en tolkning som ikke er bekreftet hos SSB.
  Kokosmelk og sukkerkulør følger fortsatt kategorien, for ingen gruppe passer tydelig.
- **1.4.0 (1.1.2027):** fire nye varer fra den store piloten (#696). Fiskekraft, kyllingkraft og worcestersaus følger
  samme gruppe som grønnsakskraft, og rødvin følger samme gruppe som hvitvin. Ingen andre koblinger er endret.

## Versjoner

- **1.2.0 (26.12.2026):** gamle butikkpriser justeres, og priser over tre år brukes ikke.
- **1.1.0 (26.12.2026):** pris per spiselig kilo.
- **1.0.0:** gram × kr/kg uten korreksjon.
