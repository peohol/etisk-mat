# ADR 20261228-zez8: Pakningsvekten er den maten oppskriften bruker

- Status: Akseptert
- Dato: 2026-12-28
- Bygger på: ADR 0179 (prisfylling), ADR 0191 (avrent andel for varer i lake)
- Saker: [#870](https://github.com/peohol/etisk-mat/issues/870), [#871](https://github.com/peohol/etisk-mat/issues/871)

## Kontekst

Kiloprisen er butikkprisen delt på pakningsvekten. To varer viste at vekten på pakningen kan gjelde noe annet enn
maten i oppskriften:

- Hermetisk sopp oppgir 184 g med vann. Navnet sier ikke at soppen ligger i lake, så prisen ble 53,8 kr/kg. Uten
  vannet er den 86,8 kr/kg.
- Buljongterninger på 80 g gir 4 liter kraft. Oppskriften bruker ferdig kraft, men prisen ble lagret per kilo
  terning, omtrent 50 ganger for høyt.

## Beslutning

### Hermetikk i væske

1. **Ingredienslisten avgjør om hermetikk ligger i væske.** Varen står i en av Kassalapps kategorier
   «Hermetisk …», vann er andre ingrediens, og resten er salt, sukker, eddik og tilsetninger. Hermetiske tomater er
   unntatt, for der er væsken med i oppskriften. Står det tomatpuré, fløte, olje eller løk etter vannet, er væsken
   en saus som spises, og varen regnes som før.
2. **Rekkefølgen:** oppgitt avrent vekt, så andelen produsenten oppgir i listen («Champignon 62 %»), så standardens
   andel når en regel gir lov (ADR 0191). Uten noen av dem avvises varen (`drained_weight_unknown`). Produsentens
   andel gjelder også varer der navnet sier at de ligger i lake.
3. **Andelen er en tilnærming.** Den gjelder varen slik den ble lagt i boksen. Pakningskilden lagres som
   `drained_share`, og prisen får en fast merknad. Er butikkene uenige om andelen, regnes den som ukjent.

### Ferdig kraft

4. **Ingredienser som er ferdig kraft, prises etter hvor mye kraft pakningen gir** (`isReadyStock` i
   `packages/domain`). Volumet hentes fra feltet, navnet eller en annen butikk med samme strekkode. Er bare vekten
   kjent, eller gjelder volumet et konsentrat eller én terning, avvises varen (`stock_yield_unknown`). Det holder at
   én butikk sier det. Er butikkene klart uenige om volumet, avvises varen (`package_size_disputed`).
5. **Kilo og liter som ikke kan gjelde det samme, avvises for andre ingredienser** (`package_size_disputed`).
   Grensen er en faktor på 4. Matvarer veier fra omtrent 0,4 til 1,4 kg per liter, så vanlige varer rammes ikke.

`price_candidates` viser i `packageWeightNote` hva vekten bygger på når den ikke er pakningens egen.

## Kontroll

Gamle og nye regler er sammenlignet på varene fra 130 strekkoder med hermetikk og buljong, 679 treff på vanlige
søk og de 87 varene som gjelder som pris i dag (28.12.2026). Kokosmelk, tomatbønner, soppstuing, hermetiske tomater,
olje, melk og yoghurt er uendret. Av de lagrede prisene får bare oliven et nytt tall neste gang den hentes: 187 i
stedet for 241 kr/kg, fordi produsenten oppgir 51 % oliven.

## Konsekvenser

- Hermetikk uten oppgitt andel kan ikke lenger prises. Agenten må velge en vare med kjent andel eller avrent vekt.
- Kraft som bare selges etter vekt, avvises.
- Konsentrert fond som ikke har «konsentrert» i navnet, kan ikke kjennes igjen. Agenten må fortsatt lese hva varen er.
- CHECK-en på `weight_source` utvides med `not valid`. Migrasjonen må kjøres før den første prisen med
  `drained_share` lagres; til da avviser databasen den.
