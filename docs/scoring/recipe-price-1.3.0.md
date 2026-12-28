# Pris per porsjon (recipe-price@1.3.0)

Prisen er et faktatall i kroner, ikke en skår. Formelen er uendret fra [1.1.0](recipe-price-1.1.0.md), og
justeringen av gamle butikkpriser fra [1.2.0](recipe-price-1.2.0.md). 1.3.0 bestemmer hva som prises når
oppskriften oppgir vekten med bein eller skall.

## Regel

Massen er spiselig vekt ([recipe-mass@1.1.0](recipe-mass-1.1.0.md)), og kiloprisen for en hel butikkvare deles på den
samme andelen. Da prises vekten man kjøper:

    linjepris = oppgitt vekt × andel ÷ 1000 × kr/kg ÷ andel = oppgitt vekt ÷ 1000 × kr/kg

| Butikkvaren | 1350 g kyllingdeler, 74 % spiselig |
| --- | --- |
| Hel, 109 kr/kg | 1,350 × 109 = 147,15 kr |
| Uten bein, 109 kr/kg | 0,999 × 109 = 108,89 kr |

Mangler andelen, er vekten ukjent, og linjen prises ikke. Dekningskravet på 90 % av massen gjelder som før.

## Versjoner

- **1.3.0 (28.12.2026):** vekt oppgitt med bein eller skall
  ([ADR 20261228-7bss](../adr/20261228-7bss-vekt-oppgitt-med-bein-regnes-om-til-det-som-spises.md)).
- **1.2.0 (26.12.2026):** gamle butikkpriser justeres, og priser over tre år brukes ikke.
- **1.1.0 (26.12.2026):** pris per spiselig kilo.
- **1.0.0:** gram × kr/kg uten korreksjon.
