# Pris per porsjon (recipe-price@1.6.0)

Prisen er et faktatall i kroner, ikke en skår. Formelen er uendret fra [1.5.0](recipe-price-1.5.0.md). 1.6.0 bestemmer
hvilken vekt prisen regnes av når en vare veies og spises med skallet
([ADR 20261231-d6v7](../adr/20261231-d6v7-usda-som-reserve-for-vekt.md)).

## Regel

Vekten av et stykke er vanligvis uten skall, så prisen deles på den spiselige andelen. USDA veier bakepoteten med skallet, og
den spises slik. Da er vekten den man kjøper, og ingenting trekkes fra. Sier oppskriften at poteten er skrelt, trekkes
skallet fra det som spises, og prisen gjelder fortsatt hele poteten.

    2 store bakepoteter            738 g spises, 738 g kjøpes    738 × 27,45 ÷ 1000 = 20,26 kr
    2 store bakepoteter, skrelte   605 g spises, 738 g kjøpes    738 × 27,45 ÷ 1000 = 20,26 kr

Bare ingredienslinjen leses. Står «Skrell potetene» bare i et steg, regnes poteten fortsatt med skall.

Om varen er veid med skall, leses av navnet i USDA («flesh and skin»).

## Versjoner

- **1.6.0 (31.12.2026):** varer som veies og spises med skallet.
- **1.5.0 (28.12.2026):** prisen gjelder all paneringen.
- **1.4.0 (28.12.2026):** kjøtt uten skinn fra en vare med skinn.
- **1.3.0 (28.12.2026):** vekt oppgitt med bein eller skall.
- **1.2.0 (26.12.2026):** gamle butikkpriser justeres, og priser over tre år brukes ikke.
- **1.1.0 (26.12.2026):** pris per spiselig kilo.
- **1.0.0:** gram × kr/kg uten korreksjon.
