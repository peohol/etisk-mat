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
6. **Et kontrollert anslag vises merket.** Peder bestemte 26.12.2026 at leseren skal se et anslag tydelig, for
   eksempel «ca. 4 porsjoner (anslått)», med forbehold ved tallene per porsjon. Én agent foreslår antallet med
   `set_servings` ut fra retten og hele rettens vekt og energi, som koden regner ut. En annen agent gjør sitt
   eget anslag og godkjenner. Da settes `servingsEstimateApproved`, oppskriften kjøres gjennom gaten på nytt,
   og den kan vises. `servingsNotInSource` blir stående, også når redaktøren endrer antallet. En ny
   standardisering fjerner godkjenningen, og modellen kan ikke sette noen av merkene. Handlingen gjelder
   også oppskrifter som ble ferdige før regelen kom (`acceptsReviewDecision`, unntak fra ADR 0170). En
   standardporsjon per person regnes først ut når antallet er avgjort. Linjen husker mengden per person
   (`gramPerServing`), så koden regner den om når `set_servings` endrer antallet. Domeneskjemaet avviser en
   oppskrift der de to ikke stemmer.

7. **Et intervall vises helt, og koden regner med midten, rundet opp.** Sier kilden «6–8 porsjoner», ser
   leseren «6–8 porsjoner», og tallene per porsjon er regnet med 7 og merket som omtrentlige («1–2» er 2,
   «2–3» er 3). Uthentingen siterer bare kildens ord (`servingsText`), og `servingsForRange` regner ut
   antallet. Et eksakt tall i kilden går foran. Regelen gjelder alle oppskrifter
   (avgjort i appen 26.12.2026, avklaring 4e3b0f5f).

## Konsekvenser

- Oppskriftene i køen er merket og ryddet etter samme regler, og en test holder dem slik. En oppskrift som ble
  publisert før en regel om porsjoner eller mengder kom, får også åpen sak, så agentene ser den før neste
  kjøring. Testen krever saken for hver publisert oppskrift. Ti eldre oppskrifter fikk saker slik 26.12.2026.
- Tre oppskrifter var alt på nettstedet uten belagt antall. De er merket som godkjente anslag med samme antall
  som før: gresk salat 2, speilegg 1 og tzatziki 4. Anslagene er kontrollert i PR-en som innførte pkt. 6.
- `set_servings` brukes ikke når kilden oppgir et intervall. Tre oppskrifter er rettet: caprese (1–2, regnet
  som 2), arme riddere (2–3, regnet som 3) og grønnsaksuppe (6–8, regnet som 7; før 6).
