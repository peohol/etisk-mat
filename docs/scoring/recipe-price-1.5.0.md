# Pris per porsjon (recipe-price@1.5.0)

Prisen er et faktatall i kroner, ikke en skår. Formelen er uendret fra [1.4.0](recipe-price-1.4.0.md). 1.5.0
bestemmer hvilken vekt prisen regnes av når maten paneres.

## Regel

Prisen regnes av alt mel, strø og krydder oppskriften oppgir, også det som blir igjen i formen. Man må kjøpe det.
Næring, miljø, dyrevelferd og etikk regnes bare av det som fester seg
([recipe-mass@1.2.0](recipe-mass-1.2.0.md)).

Eksempel: laksen med 130,35 g hvetemel. 30,24 g regnes som spist, og prisen gjelder alle 130,35 g. Hele retten koster
62,68 kr per porsjon, som før.

Er vekten av fisken ukjent, er prisen på melet og strøet likevel kjent.

## Versjoner

- **1.5.0 (28.12.2026):** prisen gjelder all paneringen ([#869](https://github.com/peohol/etisk-mat/issues/869)).
- **1.4.0 (28.12.2026):** kjøtt uten skinn fra en vare med skinn.
- **1.3.0 (28.12.2026):** vekt oppgitt med bein eller skall.
- **1.2.0 (26.12.2026):** gamle butikkpriser justeres, og priser over tre år brukes ikke.
- **1.1.0 (26.12.2026):** pris per spiselig kilo.
- **1.0.0:** gram × kr/kg uten korreksjon.
