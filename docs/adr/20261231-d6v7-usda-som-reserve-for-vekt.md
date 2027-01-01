# ADR 20261231-d6v7: USDA som reserve for vekt

- Status: Akseptert (repo-eier svarte «Ja, fra nå av» på kort i prosjektet Dev 31.12.2026 kl. 22:48 UTC)
- Dato: 2026-12-31
- Bygger på: ADR 0084 (vekt fra Matvaretabellen og FAO), 0184 (vekter som mangler),
  [20261229-364k](20261229-364k-naering-fra-usda-nar-matvaretabellen-mangler-matvaren.md) (USDA for næring) og
  [porsjonsutredningen](../plans/porsjonssystem/README.md)

## Kontekst

Porsjonsutredningen fant tolv feil mengder. Seks av dem kom av at de godkjente kildene mangler vekten: Matvaretabellen har
én vekt for løk (160 g) og ingen for en liten, agurk bare som hel slangeagurk (325 g), ingen vekt per volum for hakket tomat,
og en stor potet på 100 g der oppskriften sier «2 large baking potatoes». USDA har alle fire. En sjuende feil kom av at all
pasta har samme vekt per volum, selv om FAO har et eget tall for makaroni.

## Beslutning

1. **Rekkefølge: Matvaretabellen, FAO, USDA, lån fra en annen vare.** Et tall vi har fra de to første, endres aldri. Et tall
   for den samme varen fra USDA går foran et lån, som gjelder en annen vare.
2. **Koblingene velges for hånd** i `packages/matvaretabellen/src/reserveWeights.ts`, med FDC-id og navnet på målet. Tallene
   leses fra en fil `import-usda-weights` lager av USDAs CSV-pakke. Filen har en kontrollsum, så et tall endret for hånd
   blir avvist.
3. **En liten vare må veie mindre enn en vanlig.** Er USDAs tall for «small» like høyt eller høyere enn den norske
   standardvekten, brukes det ikke. **En stor vare må veie mer** (1.1.2027, #1064): stor tomat er 182 g, men «1 large
   onion» forblir 160 g, fordi USDAs store løk (150 g) er lettere enn den norske standardløken. «Small head of cabbage»
   er en liten hel vare, ikke en del av den.
4. **Varianter gjelder bare linjer som nevner dem.** En ingrediens kan ha `variantWeights`: bakepotet (170, 213 og 369 g) og
   makaroni (0,39 g/ml). Vekten brukes når linjens merknad eller kildelinje nevner nettopp én variant med hele ord. Næring,
   miljø og kilopris følger fortsatt ingrediensen. Uten ordet i oppskriften gjelder den vanlige vekten. Bakepoteten er
   veid med skallet og spises slik, så prisen gjelder hele vekten
   ([recipe-price@1.6.0](../scoring/recipe-price-1.6.0.md)).
   Vekten av ett stykk kan også komme fra USDA når de to første mangler den. Saften av én lime er 44 g, i stedet for
   sitronens 33 g.
5. **Sikkerhet 0,7**, som for næring fra USDA. Ingredienssiden viser tallene og kilden.
6. **Utledes, lagres ikke.** `variantWeights` er ikke i databasen. Nettstedet, oppskriftsrettingene og pipelinen kaller den
   samme funksjonen.

## Konsekvenser

- En ny vekt krever en rad i `usdaWeightFoods.ts`, en ny import og en linje i tabellen, gjennom en vanlig PR. `fill_gap`
  godtar fortsatt bare næring fra USDA.
- Når kilden er amerikansk og ikke oppgir størrelsen på en potet, bruker vi fortsatt Matvaretabellens 55 g. Det er et eget
  spørsmål om metode, og er ikke avgjort her.
- USDAs tetthet og vekt per stykk går også foran tallet i en lagret næringsrad i databasen. I dag er den eneste slike raden (tomat) lånt fra
  agurk, så det er riktig. Får en vare en rad for seg selv med tetthet, skal den ikke ha en tetthet fra USDA.
- `assessMassProvenanceCoverage` ser bare ingrediensens egen vekt, ikke variantens. Den brukes ikke ved publisering i dag, og
  rettes når publiseringskravet strammes inn (steg 5 i planen).
- Spiselig andel hentes fortsatt ikke fra USDA.
