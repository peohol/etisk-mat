# ADR 20261228-7bss: Vekt oppgitt med bein regnes om til det som spises

- Status: Akseptert
- Dato: 2026-12-28
- Bygger på: ADR 20261226-v3f7 (pris per spiselig kilo), ADR 20261226-csfr (saker agentene kan rette)
- Sak: [#868](https://github.com/peohol/etisk-mat/issues/868)

## Kontekst

Mengdene i oppskriftene regnes som spiselig vekt. Kyllinggryten oppgir 1350 g «chicken parts», som selges med
bein. Næring og klima ble dermed regnet av 1350 g kjøtt, selv om omtrent en firedel er bein. Prisen hadde alt en
regel for vekt med bein, men den gjaldt ikke de andre beregningene, og den slo bare ut når oppskriften skrev
«med bein».

Tallene våre gjelder det som spises:

- Matvaretabellen oppgir næring per 100 g spiselig vare, og spiselig andel i eget felt.
- Klimatallene for kjøtt fra Poore og Nemecek er «Results – Retail Weight». Tilleggsmaterialet definerer
  butikkvekt som vekten etter at bein og overflødig fett er fjernet
  ([supplement](https://josephpoore.com/Science%20360%206392%20987%20-%20SUPPLEMENTARY%20MATERIALS.pdf)).
  Definisjonen er lest i et søkeutdrag, for nettstedet kunne ikke åpnes herfra.

Korreksjon for spiselig andel er en del av vedtatt metode
([forslag 05](../scoring/proposals/05-oppskriftsaggregering.md)) og sto som gjenstående i
`recipe-aggregation@1.0.0`.

## Beslutning

1. **Én regel for vekten.** `lineEdibleWeight` i `packages/domain/src/edibleWeight.ts` avgjør om vekten på linjen er med
   bein eller skall, og `resolveIngredientMassGrams` regner den om. Næring, klima, dyrevelferd, etikk og helse
   bruker den samme massen (`recipe-mass@1.1.0`). Prisen for en hel butikkvare følger vekten man kjøper
   (`recipe-price@1.3.0`).
2. **Avgjørelsen står på linjen** (`edibleWeight`: andelen, og matvaren i Matvaretabellen den kommer fra). Andelen kan
   komme fra en rad som passer stykningsdelen bedre enn ingrediensens egen rad. Er vekten uten bein, lagres 1.
3. **Sier oppskriften selv «med bein» eller «med skall», og ingen har avgjort noe,** brukes ingrediensens egen andel.
   Mangler den, eller er den 100 % fordi raden gjelder en renset vare, er vekten ukjent. Den settes aldri til 100 %.
4. **Koden stiller spørsmålet, agentene svarer.** Kjøtt, fisk og skalldyr oppgitt i vekt, der ordlyden tyder på bein
   eller skall, får saken `uncertain_edible_weight`, og oppskriften holdes tilbake. Agenten svarer med
   `set_edible_weight` og en matvarekode, ikke et tall. Koden slår opp andelen, og en annen agent kontrollerer.
   Rollene og kontrollen er de samme som for de andre sakene.
5. **Leseren ser omregningen** på linjen: «1350 g · ca. 1000 g uten bein».

## Konsekvenser

- Ingen publiserte oppskrifter endres. Av alle oppskriftene i filene er det bare kyllinggryten som får saken.
- Ordlista som utløser spørsmålet, er en heuristikk. Den kan spørre for mye, og en sjelden stykningsdel kan
  gå forbi den. Da må saken meldes til Dev.
- Endres mengden eller ingrediensen på linjen, faller avgjørelsen bort og må tas på nytt.

## Tillegg 28.12.2026: hermetikk oppgitt med væsken ([#910](https://github.com/peohol/etisk-mat/issues/910))

«1 can (15 oz) black beans, drained» ble regnet som 420 g bønner, selv om vekten gjelder boksen med væsken. Prisen var
alt per kilo uten væske ([ADR 20261228-zez8](20261228-zez8-pakningsvekten-er-den-maten-oppskriften-bruker.md)). At
væsken ikke er mat, er dermed alt vedtatt, og regelen over utvides til mengden:

1. Har kildelinjen en boks eller et glass med oppgitt vekt, og sier den at væsken helles av, får linjen saken
   `uncertain_edible_weight`. Bare kildens egne ord teller, ikke notatet modellen har skrevet. Til saken er avgjort,
   mangler linjen vekt.
2. Agenten svarer med strekkoden til en vanlig norsk butikkvare av samme slag. Koden leser andelen, i samme rekkefølge
   som prisen (ADR 0191), og en annen agent kontrollerer. Strekkoden lagres på linjen (`productEan`) ved siden av
   andelen. USDAs minsteverdi brukes ikke, for den ville gitt en for lav mengde.
3. Er vekten på boksen alt uten væske, svarer agenten at alt spises. Det gjelder soppen i kyllinggryten, som er
   avgjort sammen med dette tillegget etter Kunnskaps vurdering i #910. Vurderingen er en tolkning av FDAs veiledning,
   ikke et bevis.

Vurdert og forkastet: en fast andel per matvare i koden (ville blitt en egen tabell ved siden av prisen, og andelen
varierer mellom varer), og å la agenten skrive mengden (tall skal komme fra kilden, ikke fra en agent).

Grense: står boksens vekt uten et ord for at væsken helles av («1 can (15 oz) chickpeas»), spør koden ikke. Rettet
1.1.2027: fremgangsmåten leses også, se neste tillegg.

## Tillegg 1.1.2027: væsken helles av i fremgangsmåten ([#1078](https://github.com/peohol/etisk-mat/issues/1078))

Kilden til den veganske chilien skriver «2 cans (30 oz) red kidney beans», og først i fremgangsmåten «Rinse the beans
well». Bønnene ble dermed regnet med boksens fulle vekt. Regelen over gjelder nå også når kildens steg, eller våre egne,
sier at varen skylles eller at væsken helles av (`withLiquidFromSteps`):

1. Koden leser stegene før bevis- og skåringssteget og merker linjen (`weightWithLiquid`). Merket regnes ut på nytt hver
   gang, kan ikke settes av en modell, og følger med til databasen, så nettstedet og agent-API-et følger samme regel.
   Notatet modellen har skrevet, avgjør fortsatt ingenting.
2. Er ordlyden uklar, spør koden heller én gang for mye. Agenten kan svare at alt spises.
3. Tomat og kokosmelk brukes vanligvis med væsken. De får bare spørsmålet når de er det eneste som nevnes sammen med
   avrenningen («Drain the tomatoes»).

Alle 51 oppskriftene i filene er kontrollert: bare de tre bønnelinjene i chilien, som ikke er publisert, får merket.
Grense: nevner verken ingredienslinjen eller stegene at væsken helles av, spør koden fortsatt ikke.

## Tillegg 2.1.2027: kokevann som helles av ([#1121](https://github.com/peohol/etisk-mat/issues/1121))

Linseburgerne koker linsene i 948 ml vann, som helles av. Vannet ble regnet med, så retten veide 1,7 kg i stedet for
0,7 kg, og alle tall per 100 g ble for lave. Næring og klima gjelder det som spises, så slikt vann regnes ikke med:

1. Koden leser stegene før bevis- og skåringssteget og merker linjen med vann (`cookingWater`). Helles vannet av, er
   vekten 0. Mengden vises fortsatt, med «helles av og er ikke regnet med». Merket kan ikke settes av en modell.
   Det krever at teksten sier det rett ut: maten ble kokt i dette vannet, vannet helles av eller maten renner av rett
   etterpå, og ingen væske nevnes senere. Siles saft, suppe eller mos, er det uklart. Deig og røre som helles ut, er
   ikke avrenning.
2. Er det uklart, er vekten ukjent, og linjen får saken `uncertain_edible_weight`. Agenten svarer `pouredOff: true` eller
   `allEdible: true` (vannet blir igjen), og en annen agent kontrollerer.
3. Vann som blir igjen i supper og gryter, og vann som ris trekker til seg, telles som før.

Formler, vekter og grenser for skårene er uendret. De uavhengige fasitene regner alt uten kokevann.
Alle 67 oppskriftene i filene er kontrollert: bare linseburgerne, som ikke er publisert, får merket.
Grense: bare linjer med vann leses, ikke kraft som helles av, og salt i kokevannet regnes fortsatt med.

## Tillegg 28.12.2026: mengder målt ferdig kokt ([#932](https://github.com/peohol/etisk-mat/issues/932))

«2 cups cooked rice» måler den kokte risen, mens tallene for «Ris» gjelder den tørre. Koden regner linjen om til tørr
vekt ([recipe-mass@1.6.0](../scoring/recipe-mass-1.6.0.md)), så det trengs ingen egen ingrediens for den kokte varen.
Leseren ser «ris (kokt)» og «ca. 110 g tørr», og handlelisten viser den tørre varen. Et alternativ var en egen ingrediens
«Kokt ris» med egen næring. Den måtte også hatt egen pris, eget klimatall og egne regler for hver vare, og hadde talt
den samme varen to ganger.

Avgjør ikke kildens ordlyd om mengden er målt før eller etter koking («2 cups day-old rice»), spør koden med saken
`uncertain_cooked_amount` i stedet for å velge. Svaret lagres på linjen (`measuredAs`), og løses med `set_quantity`, så
det trengs ingen ny handling i databasen.
