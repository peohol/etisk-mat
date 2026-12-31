# ADR 20261229-364k: Næring fra USDA når Matvaretabellen mangler matvaren

- Status: Akseptert (repo-eier svarte «Ja, fast ved hull» på kort i prosjektet Kunnskap 29.12.2026 kl. 08:23 UTC)
- Dato: 2026-12-29
- Bygger på: ADR 0185 (næringsrader i databasen), 0177 (agent-API og uavhengig kontroll), 0130/0131 (datalån) og
  0107 (reservekilde for miljø)

## Kontekst

Sterk chilisaus finnes ikke i Matvaretabellen, og ingen matvare der ligner nok: den nærmeste har en firedel av
saltet ([#941](https://github.com/peohol/etisk-mat/issues/941)). Fineli er godkjent, men nettstedet slipper ikke
automatiske kall inn. Repo-eier godkjente USDA FoodData Central som fast reserve for slike hull, uten nytt
spørsmål hver gang, når en annen agent kontrollerer hvert valg.

## Beslutning

1. **Bare når Matvaretabellen mangler matvaren.** Agenten søker der først og skriver søkene i `attempts`; uten dem
   avviser `fill_gap` USDA. Kontrolløren får søkene og leter selv. Koden kan ikke avgjøre om en matvare mangler,
   så det siste ordet er kontrollørens.
2. **Bare næring.** Vekt, spiselig andel og kokt form hentes aldri fra USDA. Domeneskjemaet og databasen avviser det.
   *(Endret 31.12.2026: vekt kan nå hentes fra USDA som reserve, i koden og ikke gjennom `fill_gap`, se
   [ADR 20261231-d6v7](20261231-d6v7-usda-som-reserve-for-vekt.md).)*
3. **En lagret kopi, ikke et live-oppslag.** Vi bruker utgaven SR Legacy (april 2018), som er avsluttet, så tallene
   ikke endrer seg. USDAs live-API krever en egen nøkkel. `import-usda` lager
   `packages/matvaretabellen/src/fixtures/usda-sr-legacy.json` av USDAs CSV-pakke, stopper når en enhet eller kolonne
   er annerledes enn ventet, og utelater ferdigmat, barnemat, restaurantmat og matvarer som mangler et av tallene
   vi krever av Matvaretabellen.
4. **Samme vei som Matvaretabellen.** Valget (`fdc:<id>`) blir en uforanderlig rad i
   `ingredient_nutrition_snapshots`, med USDAs egne koder, enheter og metodekoder. `NutritionTable` sier hvordan
   en tabell leses; resten av koden er felles. Kontroll, underkjenning og visning er uendret.
5. **Omregning.** Salt = natrium × 2,5. Karbohydrat = USDAs tall minus fiber, fordi Matvaretabellen regner uten fiber.
   Et tall USDA mangler, mangler også hos oss.
6. **Sikkerhet 0,7**, mot 0,85 for Matvaretabellen: like god metode, men amerikanske sorter, oppskrifter og
   berikning. Stedfortredere får 60 % av det og høyst 0,4, som ellers.
7. **Leseren ser kilden.** Ingredienssiden sier at tallene er fra den amerikanske tabellen, og oppskriften viser
   kildene til ingrediensene som er regnet med.
8. **Et vektlån stenger ikke for næring.** En ingrediens som bare låner vekt, kan få næring fra en matvare i en av
   tabellene, siden raden lagres for seg. Et nytt næringslån avvises fortsatt, fordi det ville erstattet vektlånet.

## Konsekvenser

- Agentene kan fylle næringshull uten å spørre repo-eier. Andre nye kilder, og USDA til annet enn næring, krever
  fortsatt et ja.
- 5099 av 7793 matvarer kan velges. De fleste av de andre mangler tall for sukker
  ([kildevurderingen](../source-policy/reviews/usda-fooddata-central.md)).
- Nyere og merkevarespesifikke tall hos USDA er ikke med.
