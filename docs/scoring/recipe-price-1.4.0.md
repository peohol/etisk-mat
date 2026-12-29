# Pris per porsjon (recipe-price@1.4.0)

Prisen er et faktatall i kroner, ikke en skår. Formelen er uendret fra [1.3.0](recipe-price-1.3.0.md). 1.4.0
bestemmer hvilken andel av butikkvaren som spises når kjøttet er uten skinn, men med bein.

## Regel

Kylling med bein selges med skinnet på. Bruker oppskriften den uten skinn, må man kjøpe mer enn vekten i
oppskriften. Beinet er det samme med og uten skinn, så de to andelene fra Matvaretabellen er nok:

    kjøpt vekt = vekt uten skinn × (1 − andel uten skinn) ÷ (1 − andel med skinn)
    spiselig andel av varen = andel uten skinn × (1 − andel med skinn) ÷ (1 − andel uten skinn)

| Rå kylling | Andel uten skinn | Andel med skinn | Spiselig andel av varen med skinn |
| --- | --- | --- | --- |
| Hel | 66 % (03.292) | 71 % (03.006) | 56 % |
| Lår | 74 % (03.332) | 78 % (03.225) | 63 % |
| Lårklubbe | 66 % (03.334) | 69 % (03.331) | 60 % |
| Overlår | 82 % (03.333) | 85 % (03.330) | 68 % |

Eksempel: 1350 g kyllingdeler uten skinn, avgjort med raden for lår. 1350 × 0,26 ÷ 0,22 = 1595 g kjøpt, og
1,595 × 109 = 174 kr. Næring og klima regnes fortsatt av 1350 × 0,74 = 999 g.

- Andelen gjelder også når oppskriften oppgir spiselig vekt («300 g kylling») og prisen er for en hel kylling.
- Er vekten avgjort med en matvare med skinn, prises vekten i oppskriften, som før.
- Er butikkvaren uten avfall (filet), prises det som spises, som før.
- Parene finnes på navnet («uten skinn» og «med skinn») når tabellen hentes, og står som `withSkinFoodId` i
  `matvaretabellen-edible-part.json`. I dag er det bare kylling som har slike par.

## Kontroll av grunnlaget

Stykkvektene i Matvaretabellen er spiselig vekt. Delt på andelen gir de samme bein med og uten skinn: hel kylling
990 ÷ 0,71 − 990 = 404 g og 785 ÷ 0,66 − 785 = 404 g, og overlår 18 g og 18 g. Testene bruker stykkvektene som
fasit. Prosentene er avrundet til hele, så andelen kan være et par prosentpoeng feil.

## Kjent begrensning

En vare merket «hel» regnes som solgt med skinn. Søk i Kassalapp 28.12.2026 ga ingen kyllingdeler med bein og uten
skinn. Kommer det en slik vare, blir prisen for høy.

## Versjoner

- **1.4.0 (28.12.2026):** kjøtt uten skinn fra en vare med skinn
  ([#886](https://github.com/peohol/etisk-mat/issues/886)).
- **1.3.0 (28.12.2026):** vekt oppgitt med bein eller skall.
- **1.2.0 (26.12.2026):** gamle butikkpriser justeres, og priser over tre år brukes ikke.
- **1.1.0 (26.12.2026):** pris per spiselig kilo.
- **1.0.0:** gram × kr/kg uten korreksjon.
