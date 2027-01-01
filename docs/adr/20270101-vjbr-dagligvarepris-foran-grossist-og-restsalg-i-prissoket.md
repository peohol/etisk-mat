# ADR 20270101-vjbr: Dagligvarepris foran grossist og restsalg i prissøket

- Status: Akseptert
- Dato: 2027-01-01
- Bygger på: ADR 20261226-sdbw (agenten velger vare, koden regner), ADR 20261226-8ene (gamle priser)
- Saker: [#641](https://github.com/peohol/etisk-mat/issues/641), [#665](https://github.com/peohol/etisk-mat/issues/665)

## Kontekst

Butikken i midten ble regnet av alle butikkene i Kassalapp, også grossister (Engrosnett) og restsalg (Holdbart,
Havaristen). Flaggene i `price_candidates` bygde på ord i varenavnet, så barnemat og økologiske varer uten slike ord
så vanlige ut, mens babyspinat og kremost ble flagget. En urt i potte uten ordet «potte» fikk en altfor lav
kilopris.

## Beslutning

1. **Hver butikk har en type** i én liste (`storeType.ts`): dagligvare, grossist, restsalg eller spesialbutikk. En
   butikk som ikke står der, regnes ikke som dagligvare.
2. **Dagligvare går foran.** Har varen fersk, brukbar pris i dagligvare, teller bare dagligvarebutikkene. Regelen
   gjelder i søket, ved lagring og i fil-innhentingen.
3. **90-dagersregelen ([ADR 0179](0179-versjonerte-prisrader-i-databasen.md)) gjelder først.** Er alle dagligvareprisene for gamle, blir grossistprisen
   stående, med flagg i søket og merknad ved lagring. Agenten skal da lete etter en annen vare.
4. **Flaggene bygger på navn, merkevare, varehylle og alder** (`representativeness.ts`). Hylla er Kassalapps kategori
   eller mappene i butikkens nettadresse. Kassalapp setter økologimerkene også på vanlige varer (Babybel, Dolmio), så et
   merke teller bare når varens egen tekst sier det samme.
5. **Ferske urter med pottemål i navnet, eller på 150 g eller mer, er potteplanter** og får ingen kilopris. I et utvalg
   1.1.2027 veide skårne urter 20–40 g og potteplantene 171–650 g.
6. **Søket slår opp flere varer på strekkoden** (#665): de fem mest aktuelle med kilopris og inntil fem uten, når en
   annen butikk kan ha størrelsen som mangler. Andre varer uten kilopris får et forbehold. `notCountedReason` sier for
   hver butikk hvorfor den ikke teller med.

## Konsekvenser

- Flagg utelukker fortsatt ingen vare. Det er agenten som velger, og en uavhengig kontrollør som ser valget.
- Lagrede priser endres ikke. De følger regelen når de fornyes.
- En ny butikk i Kassalapp gir flagget «ukjent butikktype» til den er lagt inn i lista.
