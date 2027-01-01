# ADR 20270101-b7xm: Oppsummeringen av måltidene regnes av det som er laget og spist

- Status: Vedtatt
- Dato: 2027-01-01
- Bygger på: [ADR 20261228-bhmh](20261228-bhmh-rester-i-kalenderen-regnes-ut-fra-det-som-er-laget-og-spist.md),
  [ADR 20261228-v524](20261228-v524-egne-notater-etter-matlagingen-er-private-og-valgfrie.md),
  [teknisk plan for måltidsplanlegging](../plans/maltidsplanlegging-teknisk.md), leveranse 11

## Kontekst

Planen sier at innsikt er én kort oppsummering av de siste 30 dagene, med antall registrerte måltider. Resten åpnes ved
behov. Kalenderen ble tatt i bruk 28.12.2026, så det finnes ennå ikke nok historikk til å vise noe. Beregningen kan
likevel bygges og prøves på håndregnede eksempler.

## Beslutning

- **Én linje nederst i kalenderen**, «Siste 30 dager: 14 måltider». Den kommer først når minst ti måltider er registrert.
  Tallene for perioden før vises bare når også den har minst ti.
- **Planer teller aldri.** Mat telles som laget den dagen den lages, og som måltid den dagen den spises. To retter til samme
  middag er ett måltid. Er det ikke sagt hvor mye som ble spist samme dag, regnes det som et måltid.
- **Pris og klima er per porsjon som ble laget,** så seks porsjoner over to dager koster det samme som de ville gjort på én.
  Er antallet ikke valgt, gjelder det oppskriften gir, som på handlelista. Tallene er hele måltidet, med tilbehøret retten ble
  laget med, slik de var den dagen (`recipe_snapshots`).
- **Porsjonen er oppskriftens egen,** også for den som har et fast kalorimål. Menyforslagene og handlelista ganger da opp eller
  ned, så tallene der kan være andre. Hvilket mål som gjaldt da retten ble laget, lagres ikke. Teksten under tallene sier hva
  de gjelder. Skal de følge målet, må det lagres med matlagingen.
- **Hull vises.** Under tallet står det hvor mange av gangene det bygger på. Har under halvparten et helt tall, står det «For
  få tall». En delsum regnes som ukjent.
- **Notert tid** vises bare når brukeren fører notater.
- **Ingen dom.** Oppsummeringen sier ikke om noe er bra eller dårlig, og at den bare gjelder maten som er registrert.
- **Ingenting nytt lagres om brukeren.** Den frosne oppskriften får også den hele prisen uten avrunding
  (`comparablePriceNok`), fordi den ikke kan regnes ut i ettertid.

## Konsekvenser

- Skårene er ikke med. Hvordan de skal slås sammen over en periode, må avgjøres først (prinsipp 8 i AGENTS.md).
- Ernæring over tid kommer når det finnes historikk, etter reglene i
  [utredningen](../scoring/proposals/09-ernaeringsdekning-over-tid.md).
- Brukerens KI-agent får ikke oppsummeringen.
