# ADR 20261226-v3f7: Pris per spiselig kilo

- Status: Akseptert
- Dato: 2026-12-26
- Bygger på: ADR 0177/0179 (agenter velger vare, koden regner), ADR 0130/0131 (datalån), ADR 0185
  (Matvaretabellen-rader i databasen), ADR 0074 (ærlige hull),
  [#645](https://github.com/peohol/etisk-mat/issues/645)

## Kontekst

Mengdene i oppskriftene er spiselig vekt, men butikkprisen for en hel vare gjelder også skall, stein og
skrell. 200 g vannmelon ble regnet som 200 g av en hel melon, 4,98 kr. Man må kjøpe omtrent 435 g hel
melon for å få 200 g å spise, så riktig pris er 10,83 kr.

## Beslutning

1. **Linjepris = gram i oppskriften ÷ spiselig andel × kr/kg.** Laveste og høyeste typiske pris rettes på
   samme måte, hver ut fra sin egen vare. Regelen gjelder bare pris, ikke næring og klima. Formelen er
   versjonert som `recipe-price@1.1.0` ([beskrivelse](../scoring/recipe-price-1.1.0.md)).
2. **Regelen står ett sted**, `ediblePrice` i `packages/domain`. Oppskriften, handlelista, ingredienssiden
   og agentenes prisoppslag bruker den. Ingen ingredienser har egne unntak.
3. **Andelen kommer fra Matvaretabellen** (`ediblePart`), hentet av kode som en versjonert tabell for alle
   matvarene med kildekode. Kilden er alt godkjent. En ingrediens som får næringen fra
   en annen matvare, får også andelen derfra, enten det er et datalån eller en hentet rad (ADR 20261226-r8cf).
   Er matvaren en stedfortreder, brukes andelen likevel ikke når den er 100 %: stedfortrederen kan være
   frossen, tørket eller renset, og sier da ingenting om skall og stein. Andelen regnes da som ukjent
   (punkt 7). Stykkvekter overtas aldri fra en stedfortreder, fordi de avhenger av hvor stor varen er.
4. **Hver butikkvare er merket hel eller renset.** Merket er en del av oppslaget
   (`2000403200005:hel`), så agenten må ta stilling til det, og kontrolløren ser det i kontrolloppgaven.
   Prisrader kan ikke endres, så varene bak dagens priser er merket i `price-item-forms.json`, med om
   merket er dokumentert i kilden eller vurdert.
5. **En stykkpris rettes ikke.** Stykkvekten i Matvaretabellen er uten skall, så prisen per kilo er alt
   per spiselig kilo. Samme vare kan stå per stykk i én butikk og per kilo i en annen. Derfor regnes hver
   butikkpris om før butikken i midten velges, og databasen lagrer butikkens egen pris med merket.
6. **Vekt oppgitt med skall eller bein rettes ikke**, når oppskriftslinjen sier det uttrykkelig.
7. **Mangler merket eller andelen, rettes ikke prisen**, og nettsiden og agent-API-et sier fra. Koden antar
   aldri 100 %.

## Konsekvenser

- Priser på hel frukt, grønnsaker og urter går opp. Rensede varer og stykkpriser er uendret.
- Butikkprisene i «typisk spenn» trenger ikke stå i stigende rekkefølge når varene er av ulik type.
  Databasens krav om det er erstattet av at begge ender må finnes.
- Et prisoppslag uten merke avvises. Oppgaver som var reservert før utrullingen, må sende merket.
- Pipelinen regner ikke ut oppskriftspris; den sjekker bare om ingrediensen har pris, og er uendret.
- Batch-skriptet for det committede snapshotet velger fortsatt laveste butikkpris uten å se på merket. Det
  brukes bare som reserve når databasen ikke har pris.
- `lineWeightIncludesInedible` leser bestemte uttrykk («med skall», «shell-on»). Andre formuleringer
  fanges ikke, og prisen blir da for høy.

## Tillegg 28.12.2026: kjøtt uten skinn fra en vare med skinn

Matvaretabellens andel for kylling uten skinn gjelder kylling uten skinn, men butikken selger den med skinn. 1350 g
kyllingdeler ble derfor priset som 1350 g kjøpt ([#886](https://github.com/peohol/etisk-mat/issues/886)).

8. **Andelen gjelder varen slik den selges.** Har Matvaretabellen samme vare med og uten skinn, og begge har bein,
   regnes andelen av varen med skinn. Beinet er det samme, så de to andelene er nok. Regelen står i `ediblePart.ts`
   (`soldEdibleFractionByFoodId`) og brukes av oppskriften, handlelista, ingredienssiden og agentenes prisoppslag
   (`recipe-price@1.4.0`, [beskrivelse](../scoring/recipe-price-1.4.0.md)). Filet og annet uten bein er uendret.
   Næring og klima bruker fortsatt andelen fra Matvaretabellen for vekten i oppskriften.
