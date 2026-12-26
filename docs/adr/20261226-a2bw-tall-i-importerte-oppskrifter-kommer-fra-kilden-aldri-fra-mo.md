# ADR 20261226-a2bw: Tall i importerte oppskrifter kommer fra kilden, aldri fra modellen

- Status: Akseptert
- Dato: 2026-12-26
- Bygger på: ADR 0006, ADR 0099, ADR 0101, ADR 0123, ADR 0190

## Kontekst

Pilotkjøringen i [#674](https://github.com/peohol/etisk-mat/issues/674) viste to steder der modellen
fortsatt anslo tall i importerte oppskrifter:

- Oppgir ikke kilden antall porsjoner, skrev standardiseringen et tall uten å merke det. Næring, klima og
  pris per porsjon bygger på tallet. Det gjaldt 18 av oppskriftene i køen.
- Prompten ba modellen anslå vekten av en del («skive», «fedd»). Loff fikk 30 g per skive, mens
  Matvaretabellen oppgir 40 g.

Innhentingen fra Matvaretabellen fant heller ikke spinat, pasta, brunt sukker og sennep, og mange nye varer
fikk kategorien «annet».

## Beslutning

1. **Porsjoner må være belagt.** Uthentingen oppgir `servings` sammen med `servingsText`, kildens egne ord.
   Koden avviser svaret hvis teksten ikke står i kilden eller ikke inneholder tallet. Har oppskriften et
   annet antall enn kilden, stopper standardiseringen.
2. **Et anslag merkes og holdes tilbake.** Mangler antallet i kilden, setter koden `servingsNotInSource` på
   oppskriften. Vurderingssteget lager da saken `missing_servings`, som ikke kan avvises.
   «Gjør synlig» og seedingen til katalogen stopper oppskriften etter samme merke (`isReadyForCatalog`).
3. **Vekt per stykk og per del kommer fra kildebelagte fakta** (`gramPerPiece`, `gramPerCountedUnit`).
   Koden fjerner en vekt modellen har skrevet på en `stk`-linje, med mindre kildelinjen selv oppgir den
   («2 cans (400 g each)»). Finnes det ingen fakta, mangler vekten synlig.
4. **Riktig variant fra Matvaretabellen.** Søket bruker tilstanden på oppskriftslinja (frossen, tørket,
   hermetisk). Tørr er grunnformen i gruppen «Gryn, ris og pasta». Varianter som bare skiller seg på
   opprinnelse, regnes som samme vare. Ulike sorter (ris, linser) er fortsatt usikre og vurderes.
5. **Kategorien følger ensartede matvaregrupper.** Grønnsaker (6.2), belgvekster (12), bær og frukt (13.1,
   13.2), nøtter (14.2), urter og krydder (16) og middagstilbehør (10.11) gir en kategori. Produkter og
   blandede grupper (ketchup, syltetøy, frø, poteter, sukker, diverse) gir «annet», som er nøytralt i
   helseskåren, og innhentingen melder at kategorien må vurderes. Reservekategorien fra
   Poore & Nemecek (ADR 0076) er fjernet, for den gjettet råvarens kategori på bearbeidede produkter.

## Konsekvenser

- Oppskriftene i køen er merket og ryddet etter samme regler, og en test holder dem slik.
- Tre oppskrifter var alt på nettstedet uten belagt antall (gresk salat, speilegg, tzatziki). De er ikke
  merket, for da ville seedingen fjernet dem. Hvordan et anslag skal vises og avklares, er Peders valg; til
  det er avgjort, er kildens tall den eneste veien ut av saken.
- Oppgir kilden et intervall («6–8 porsjoner»), er regelen ikke avgjort. Denne beslutningen endrer ikke det.
