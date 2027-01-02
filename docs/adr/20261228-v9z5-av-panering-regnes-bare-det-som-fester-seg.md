# ADR 20261228-v9z5: Av panering regnes bare det som fester seg

- Status: Akseptert
- Dato: 2026-12-28
- Bygger på: ADR 20261228-7bss (vekt med bein regnes om til det som spises), ADR 0184 (regler med tillatelse)
- Sak: [#869](https://github.com/peohol/etisk-mat/issues/869)

## Kontekst

Ovnsbakt laks med panko vendes i 237 ml mel med en spiseskje salt og en spiseskje pepper, og så i 237 ml panko. Det
meste blir igjen i formen. Regnes alt som spist, får retten 5,1 g salt per porsjon i stedet for 1,4 g. Vedtatt metode
sier at næring og miljø gjelder det som spises, men ikke hvor mye panering som fester seg.

Kunnskap har regnet ut andeler for fisk fra Matvaretabellen og fått dem kontrollert. Repo-eier fikk valget lagt frem
28.12.2026 og valgte «Bare det som fester seg».

## Beslutning

1. **Næring, miljø, dyrevelferd og etikk regnes av det som fester seg.** Prisen regnes av alt oppskriften oppgir.
2. **Andelene er faste for fisk:** 4,5 g mel per 100 g rå fisk uten bein, 23 g strø når fisken bare vendes i strø, og
   18 g når det er mel under. Aldri mer enn oppskriften oppgir. Det som er blandet i melet, følger melet. Grunnlaget og
   usikkerheten står i [recipe-mass@1.2.0](../scoring/recipe-mass-1.2.0.md).
3. **Annen mat har ingen kontrollert kilde.** Da teller alt oppskriften oppgir, og leseren får vite det. En agent kan
   aldri anslå et tall.
4. **Bare rollen lagres på linjen** (`coating`: maten, melet, det som er blandet i melet, eller strøet). Andelen avhenger
   av de andre linjene og regnes ut hver gang. Dermed følger den med når en mengde rettes. Mangler maten vekt, er
   også paneringen ukjent.
5. **Koden stiller spørsmålet, agentene svarer.** Sier trinnene at noe vendes i mel eller strø, får oppskriften saken
   `uncertain_coating` og holdes tilbake. Agenten svarer med `set_coating` og linjenumre, og en annen agent
   kontrollerer. Er det ikke panering, lagres det, så spørsmålet ikke kommer igjen.
   Avgjørelsen gjelder bare så lenge alle linjene den har roller for, er de samme (ingrediens og kildelinjer). Er en
   av dem byttet, fjernet eller flyttet, kommer saken tilbake i køen.
6. **For fisk kreves en avgjort regel med tillatelsen `coating_adherence`.** Slik kan regelen avgrenses eller endres i
   avklaringene uten ny kode.
7. **Leseren ser oppskriftens mengde og anslaget** på linjen: «237 ml hvetemel · ca. 30 g fester seg (anslag)».

## Konsekvenser

- Laksen er den eneste oppskriften i filene som får saken. Den må kjøres på nytt for å få den, og er fortsatt holdt
  tilbake av oljen og sitronsaften, som ikke er avgjort.
- Egg og sitronsaft i en panering er ikke med i regelen. De teller som før. Olje: se tillegget under.
- Vendes ulik mat i ulikt mel i samme oppskrift, kan ikke regelen skille dem. Agenten skal da melde fra.
- Kjenner ikke koden igjen ordlyden i trinnene, stilles ikke spørsmålet, og alt teller, som før.

## Tillegg 2026-12-28: olje blandet i strøet (#919)

Lysing med urter og pinjekjerner vendes i strø der to spiseskjeer olje er blandet inn. Omtrent en tredel av strøet
fester seg, men all oljen ble regnet som spist. Det følger av repo-eiers valg at også oljen regnes slik.

1. **Rollen «blandet i strøet» (`crumb_mix`)** får samme andel som strøet. Den gjelder olje, smør, salt og annet som
   ifølge stegene blandes i strøet før maten vendes i det. Agenten oppgir linjene i `mixedInCrumbs`.
2. **Olje på fisken, i pannen eller i formen** teller som før. Uten merkingen er alt som før.
3. **Får den samme maten også olje over seg uten mengde,** regnes den etter regelen for ovn (ADR 0184 pkt. 18), i
   tillegg til oljen i strøet. Det er ikke dobbelttelling: oljen i strøet har kildens mengde og er en del av maten,
   mens regelen gjelder fett som kommer utenpå. Koden teller derfor oljen i strøet med i vekten av maten, og ikke
   som annet stekefett.
4. **Prisen** regnes fortsatt av alt. Utregningen står i [recipe-mass@1.5.0](../scoring/recipe-mass-1.5.0.md).
5. **Et spørsmål som er åpnet på nytt (`context.reopenedAt`), følger med til neste kjøring** til det er besvart
   (`carryOverReopenedIssues`, #924). Kjøringen finner det ikke selv, fordi linjene alt har roller.

## Tillegg 2.1.2027: mel og strø uten mengde ([#1125](https://github.com/peohol/etisk-mat/issues/1125))

Laksen som trekkes i rødvin, vendes i hvetemel, og kilden sier bare «Flour». Etter repo-eiers regel teller bare det som
fester seg, og det kan regnes ut uten kildens mengde:

1. **Linjen får det som fester seg**, med andelene i punkt 2: 672 g laks × 4,5 g per 100 g = 30 g mel. Den er merket som
   anslag, på samme måte som stekefett.
2. **Agenten oppgir bare linjene med fisken** (`set_quantity` med `coatedFish`), og en annen agent kontrollerer. Det
   kreves samme tillatelse som i punkt 6, og vekten av fisken må være avgjort og innført først.
3. **Prisen regnes av samme mengde**, fordi kilden ikke oppgir noen annen.
4. Spørsmålet i punkt 5 stilles ikke for en slik linje. Oppgir kilden mengden strø, stilles det fortsatt for strøet.
5. Annen mat enn fisk avvises som før.
