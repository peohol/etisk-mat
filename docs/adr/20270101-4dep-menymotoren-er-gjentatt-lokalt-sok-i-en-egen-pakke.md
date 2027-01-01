# ADR 20270101-4dep: Menymotoren er gjentatt lokalt søk i en egen pakke

- Status: Vedtatt
- Dato: 2027-01-01
- Bygger på: [teknisk plan for måltidsplanlegging](../plans/maltidsplanlegging-teknisk.md) del 5, der fire metoder er prøvd mot hverandre

## Kontekst

Peder bestilte resten av planen fortløpende 01.01.2027. Leveranse 6 er motoren bak «Foreslå middager», uten noe synlig i appen.

## Beslutning

- **Egen pakke, `packages/menu-engine`,** uten kjennskap til database, bruker eller skjerm. App og MCP skal bruke den samme.
- **Kravene avgjøres av `checkMenu`,** både når retter velges ut og når svaret kontrolleres. Det finnes ikke en egen tolkning av et krav i motoren.
- **To søk.** Det første ser bare på kravene og er fullstendig, så «umulig» betyr at alt er prøvd. Rekker det ikke å avgjøre det, sier
  motoren det. Det andre leter etter den beste menyen fra mange startpunkter. Svaret er det beste vi fant, ikke bevist best.
- **Samme oppgave gir samme svar.** Rettene sorteres, og de tilfeldige valgene har fast startverdi.
- **Ukjent består aldri et krav.** Går det bare med retter der noe er ukjent eller ligger i grenseland, er svaret «usikkert», med hvilke
  retter det gjelder. Et krav om «høyst» teller også med rettene som kanskje hører til.
- **Går det ikke, prøves én og én lettelse på ordentlig,** og bare de som hjelper, foreslås. Allergier foreslås aldri lettet på.
- **Et ønske koster, et krav stenger.** Skår rundes til nærmeste 5 poeng og pris til nærmeste 5 kroner før de veies, så forskjeller
  under usikkerheten ikke avgjør. Et ukjent hensyn regnes som midt på skalaen.
- **Motoren har ingen standardvekter.** De er et normativt valg for Peder (leveranse 7). Kalleren må oppgi dem, og testene bruker egne.
- **Tallene den legger til grunn selv, er forslag og ikke vedtatt.** De står samlet i `assumptions.ts`: 5 poeng og 5 kroner som
  minste forskjell, prisskala til 100 kroner per porsjon, midt på skalaen for det ukjente, og hvor fort trekket for like middager avtar.
  Peder avgjør dem sammen med vektene, før motoren tas i bruk i appen.

## Konsekvenser

- En uke med 50 retter tar omtrent 0,3 sekunder, og to uker med 60 retter omtrent ett sekund, målt i arbeidsmiljøet.
- Små oppgaver kontrolleres mot alle mulige menyer. Større kontrolleres mot et lengre søk, som ikke er en fasit.
- Hvem som er en hel middag, avgjøres før motoren, og venter på svaret om [hele måltider](../plans/hele-maltider.md).
- Prøvd på oppskriftene på nettstedet 01.01.2027 med oppdiktede testvekter: alle krav ble holdt, på under 0,1 sekund. Uten
  regler for hele middager foreslo den også salsa og tzatziki til middag, så de reglene må på plass før noe vises.
- Hele pakker og holdbarhet kan regnes med, men appen har ikke tallene før leveranse 10.
