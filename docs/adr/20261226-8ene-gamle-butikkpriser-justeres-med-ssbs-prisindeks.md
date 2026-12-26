# ADR 20261226-8ene: Gamle butikkpriser justeres med SSBs prisindeks

- Status: Akseptert (Peder, 26.12.2026)
- Dato: 2026-12-26
- Bygger på: ADR 0077 (SSB som kilde for pris), ADR 0177/0179 (versjonerte prisrader), ADR 0074 (ærlige hull),
  [#640](https://github.com/peohol/etisk-mat/issues/640) (90 dager),
  [#730](https://github.com/peohol/etisk-mat/issues/730)

## Kontekst

Kassalapp beholder den siste prisen fra butikker og varer den ikke lenger følger. Siden
[#640](https://github.com/peohol/etisk-mat/issues/640) teller ferske priser alltid først, men finnes ingen, ble
den gamle prisen brukt som om den gjaldt i dag. 26.12.2026 gjaldt det ti varer, og prisen på basilikum var fra
august 2023. SSB var godkjent som kilde for prisutvikling, men ble ikke brukt.

## Beslutning

1. **Ferske butikkpriser går alltid først.** En pris over 90 døgn justeres med SSBs konsumprisindeks for nærmeste
   varegruppe, til den siste måneden SSB har tall for. Formelen er `recipe-price@1.2.0`
   ([beskrivelse](../scoring/recipe-price-1.2.0.md)).
2. **En justert pris vises som «anslått»**, med datoen for butikkprisen og SSB som kilde, på oppskriften,
   ingredienssiden og handlelista. Agentene ser både butikkprisen og anslaget.
3. **En pris over tre år brukes ikke.** Varen mangler da pris, også når det finnes en reservepris i koden, og
   hullet går til agentene som andre hull.
4. **Ukjent dato kan ikke justeres.** Prisen brukes som den er, med forbehold. Ingen priser i databasen er slik per
   26.12.2026.
5. **Prisraden endres aldri.** Justeringen gjøres når prisen leses, av samme kode for nettsiden, agent-API-et og
   pipelinen, så anslaget alltid følger den nyeste indeksen.
6. **Indeksen er kildedata i repoet**, hentet med `acquire-ssb-price` og oppdatert hver måned gjennom en vanlig PR.
   Koblingen fra ingrediens til varegruppe er en tabell med egen versjon, gjennomgått av Kunnskap.

## Konsekvenser

- Anslaget er svakt for ferske grønnsaker og frukt (sammenligning med faktiske priser i
  [formelbeskrivelsen](../scoring/recipe-price-1.2.0.md#svakhet)). Den varige løsningen er ferske priser;
  [#639](https://github.com/peohol/etisk-mat/issues/639) gir det for det meste av løsvekten.
- En oppskrift kan miste prisen når en vare passerer tre år. Da står det hvilken vare som mangler pris.
- Fasittesten regner prisene for dagen prisgrunnlaget ble eksportert, så nye måneder i indeksen ikke endrer fasiten.

## Vurdert

- **Bredere gruppe når den nærmeste svinger mye gjennom året.** Foreslått av Kunnskap for blant annet
  rotgrønnsaker og melon. Prøvd mot ferske priser var snittavviket omtrent det samme, så vi holder oss til
  nærmeste gruppe.
- **Lagre den justerte prisen i databasen.** Da måtte hver rad skrives på nytt når indeksen endres, og
  butikkprisen kunne ikke skilles fra anslaget.
