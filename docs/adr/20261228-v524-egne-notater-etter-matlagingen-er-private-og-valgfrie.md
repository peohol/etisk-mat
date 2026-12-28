# ADR 20261228-v524: Egne notater etter matlagingen er private og valgfrie

- Status: Vedtatt
- Dato: 2026-12-28
- Bygger på: [ADR 20261228-bhmh](20261228-bhmh-rester-i-kalenderen-regnes-ut-fra-det-som-er-laget-og-spist.md),
  [teknisk plan for måltidsplanlegging](../plans/maltidsplanlegging-teknisk.md)

## Kontekst

Peder ønsket 28.12.2026 at man raskt kan oppgi tidsbruk, opplevd vanskelighetsgrad og hvor god maten ble når retten er
ferdig, «men bare hvis brukeren ønsker å føre slik statistikk». Det er siste del av leveranse 2, «Hverdagen endrer seg»,
sammen med «Ikke foreslå igjen».

## Beslutning

- **Av til brukeren slår det på.** Valget står nederst i kalenderen. Uten det er kvitteringen og kalenderen som før.
- **Notatet hører til én matlaging** (`dish_feedback`). Alle tre feltene er valgfrie. Det kan endres og tømmes, og
  forsvinner når matlagingen angres eller kontoen slettes. Slås valget av, blir notatene liggende skjult.
- **Notatet er privat.** Det er ikke det samme som stjernene på oppskriftssiden, som alle ser snittet av. Smaken påvirker
  verken dem eller skårene (nytelse skåres ikke, ADR 0036). Skal stjernene bli private, som planen foreslår, er det et
  eget valg.
- **Tiden foreslås, men fylles ikke inn.** Appen viser tiden siden matlagingen startet, og brukeren trykker på den hvis
  den stemmer.
- **«Ikke foreslå igjen»** (`dish_blocks`) tar retten ut av lista når man velger rett. Den finnes fortsatt med søk, blir
  liggende der den er planlagt, og valget oppheves nederst i kalenderen. Menymotoren skal følge samme liste.
- **Et gammelt skjermbilde overskriver aldri et nyere notat:** hver lagring sier hvilken versjon brukeren så.

## Konsekvenser

- Oversikter over tid og smak hører til innsikt, som ikke er bestilt. Til da vises notatet på retten i kalenderen.
- Brukerens egen KI-agent får verken notatene eller listen. Det krever en egen vurdering av tilgangen.
- Migreringen er bakoverkompatibel, men den nye koden trenger den. Den kjøres rett etter sammenslåing.
