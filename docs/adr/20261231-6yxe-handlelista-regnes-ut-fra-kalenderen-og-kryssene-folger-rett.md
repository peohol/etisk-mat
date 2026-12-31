# ADR 20261231-6yxe: Handlelista regnes ut fra kalenderen, og kryssene følger retten

- Status: Akseptert
- Dato: 2026-12-31
- Bygger på: ADR 0086 (utledet handleliste), ADR 20261228-fsa4 (måltidskalenderen),
  ADR 20261228-bhmh (porsjoner og rester). Bestilt av Peder 31.12.2026 som leveranse 3 i
  [teknisk plan](../plans/maltidsplanlegging-teknisk.md).

## Kontekst

Rettene i kalenderen skal gi én handleliste. Tas en rett bort, skal bare det den trengte forsvinne, og
det brukeren alt har krysset av, skal stå. Det gamle utkastet (#852) lagret lista som en kopi per uke.
Da må kopien holdes i takt med kalenderen hver gang en rett flyttes, byttes eller får flere porsjoner.

## Beslutning

- **Lista lagres ikke.** Den regnes ut fra rettene som skal lages, med porsjonene som er valgt. Rester
  og retter som er laget, trenger ingen varer. Vann fra springen er aldri med.
- **Et kryss gjelder én vare til én rett, med mengden brukeren så.** Det følger retten når den flyttes,
  og slettes med den. Trenger lista mer enn det som er krysset av, blir varen stående med «mangler X g».
- **Lista følger dagens oppskrift** til retten er laget. Den må stemme med det matlagingsmodus viser.
  Det avviker fra utkastet, som frøs oppskriften ved planlegging. Endres oppskriften, endres ikke
  mengden som er krysset av, og heller ikke en rett som er laget (den har sitt eget øyeblikksbilde).
- **Handledager er faste ukedager** brukeren kan velge. Maten til en dag handles på siste handledag før
  den, eller samme dag. Uten valgte dager vises én liste for de neste sju dagene.
- **Det brukeren har hjemme, står for seg.** Vi vet ikke hvor mye som er igjen, så det skal sjekkes og
  er ikke med i summen.
- **Egne varer** er fri tekst og kobles ikke til ingredienser eller priser.
- Retter fra «Hva kan jeg lage?» har ingen dag. De vises som før, under «Retter uten dag».
- Alt er privat for brukeren (RLS) og slettes med kontoen.

## Konsekvenser

- Ingen kopi kan komme i utakt med kalenderen, og en flytting krever ingen ny lagring av lista.
- To telefoner i butikken overskriver ikke hverandre, for hvert kryss er en egen rad.
- En handlet vare til en rett som tas bort, huskes ikke. Lista sier hva som mangler til rettene, ikke
  hva som står i skapet. Et lager med mengder er en egen, senere leveranse.
- Forskjellen en endring i kalenderen gir på lista, regnes ut med samme funksjon før den lagres. Fjernes,
  byttes eller flyttes en rett, eller endres porsjonene, ser brukeren hva som utgår, kommer til og får ny
  mengde, og kan gå tilbake. Endres ikke lista, lagres det med en gang. Kan forskjellen ikke regnes ut,
  sies det, og brukeren kan endre likevel.
- Alt som skal handles til én rett, kommer fra ett sted (`linesFor` i `trips.ts`). Der kobles motoren for
  praktiske mengder på.
