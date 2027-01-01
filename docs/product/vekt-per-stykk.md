# Vekt per stykk

Hva ett stykke veier når oppskriften sier «1 løk» eller «en halv squash». Leseren ser antallet, og vekten brukes til
næring, skårer, pris og handleliste ([ADR 0029](../adr/0029-optional-canonical-mass-for-stk.md)). Kartlagt 1.1.2027 for
[#1060](https://github.com/peohol/etisk-mat/issues/1060). Tallene i koden gjelder; tabellene her er en oversikt.

## Reglene

1. **Oppskriftens egen vekt går alltid foran** («2 bananer (200 g)»).
2. Ellers gjelder Matvaretabellens vekt for varen, så USDAs, og til slutt et kontrollert lån fra en lignende vare
   ([ADR 20261231-d6v7](../adr/20261231-d6v7-usda-som-reserve-for-vekt.md)).
3. **Uten oppgitt størrelse gjelder den norske vekten, også når kilden er amerikansk.** Den som lager maten, bruker en
   norsk vare. Dette er dagens praksis, ikke et endelig vedtak. For potet er det et åpent spørsmål
   ([ADR 20261231-d6v7](../adr/20261231-d6v7-usda-som-reserve-for-vekt.md), konsekvenser), og der betyr det mest.
4. **«Liten» og «stor» bruker egen vekt når en kilde har den**, og når den stemmer med den vanlige vekten: en liten må veie
   mindre, og en stor mer. Ellers gjelder den vanlige vekten.
5. **Deler er ikke hele stykker.** «2 stilker selleri» regnes aldri som to hele selleri. Mangler delen en vekt, er vekten ukjent.
6. **Uten kilde settes ingen vekt.** Det gjelder også hele krydder som tas ut før servering.

## Spiselig vekt og det man kjøper

Vekten per stykk er det som spises, uten skall, stein og skrell. Næring og skårer bruker den direkte. Prisen deler på
spiselig andel, så man betaler for hele varen:

    1 banan: 120 g spises, 66 % er spiselig, altså ca. 180 g i butikken
    1 egg:    55 g spises, 88 % er spiselig, altså ca. 63 g med skall

Kilden sier ikke dette uttrykkelig. Det bygger på at tallene ligger nær USDAs vekter uten skall: banan 118 g, mango 336 g
(335 g i Matvaretabellen) og lime 67 g (65 g). Bakepotet er unntaket, for den veies og spises med skallet.

Handlelista teller stykker når varen kjøpes enkeltvis, og bruker da antallet i oppskriften.

## Vektene i bruk

Gram per stykk, spiselig. «USDA» er vekten for middels størrelse, bare til sammenligning.

| Vare | Vanlig | Liten | Stor | USDA | Merknad |
| --- | --- | --- | --- | --- | --- |
| Agurk | 325 | 158 | | 301 | Den lille er veid uten skall |
| Aubergine | 285 | | | 548 | USDAs er en stor variant, med skall |
| Avokado | 175 | 130 | 220 | 201 | Midt mellom liten og stor |
| Banan | 120 | 101 | | 118 | |
| Brokkoli | 395 | | | | USDA har bare bunt (608 g) |
| Cherrytomat | 15 | | | 17 | |
| Chilipepper | 7 | | | 45 | USDAs er en annen type. Serrano veier 6 g |
| Egg | 55 | | | 44 | USDAs «large» er 50 g |
| Gulrot | 80 | 50 | | 61 | |
| Hodekål | 1150 | 714 | | 908 | |
| Hvitløk, hel | 45 | | | | Et fedd er 3 g i begge kildene |
| Jalapeño | 14 | | | 14 | |
| Kyllingfilet | 195 | | | | Porsjonen i Matvaretabellen, avgjort regel. Settes på linjen |
| Løk og rødløk | 160 | 70 | | 110 | |
| Nepe | 40 | | | 122 | Norske neper er mindre. Usikker |
| Paprika | 145 | 74 | | 119 | |
| Pastinakk | 100 | | | | |
| Potet | 55 | 30 | 100 | 213 | USDAs er med skall. Bakepotet har egen vekt |
| Sitron | 80 | | | 58–84 | Saften av én er 33 g |
| Sjampinjong | 18 | 10 | | 18 | |
| Squash | 285 | 118 | | 196 | |
| Stangselleri, hel | 380 | | | | En stilk er 33 g i Matvaretabellen |
| Søtpotet | 130 | | | 130 | |
| Tomat | 95 | | | 123 | USDAs «small» er 91 g, for likt til å bruke |

Vanlig vekt er fra Matvaretabellen. Liten er fra USDA, unntatt avokado og potet.

## Hvor mye usikkerheten betyr

Alle publiserte retter med varer i tabellen ble regnet på nytt med USDAs vekter i stedet for de norske (egg som «large», og
skallet trukket fra for potet). Det er et grovt mål på hvor feil vektene kan være:

- **Potet er den mest usikre vekten.** En vanlig norsk potet er 55 g, og USDAs er ca. 175 g uten skall. Karrigryten, som har tre
  poteter uten oppgitt størrelse, går fra 437 til 494 kcal per porsjon (+13 %) og blir 2,40 kr dyrere.
- Skårene flyttet seg høyst rundt tre poeng, også i karrigryten.
- Små retter kan få store utslag i prosent: grønnsaksuppen går fra 46 til 61 kcal, og coleslaw fra 127 til 114.
- Prisen endret seg mest i grønnsaksuppen (+2,61 kr per porsjon), karrigryten (+2,40) og timatim fitfit (+1,68).

## Det som mangler vekt

- **Ingen hele varer i publiserte retter mangler vekt.** Laurbærblad, hel nellik, pepperkorn og kanelstang mangler den, men de
  smaker bare til og tas ut. Urter i blader vises uten å telle, slik repo-eier har bestemt.
- **Uten egen vekt for størrelsen:** liten aubergine og liten jalapeño. Ingen av kildene har den, så vanlig vekt brukes.
- **Hode:** «1 small cabbage» gir 714 g, men «1 small head of cabbage» gir 1150 g, for koden leser «head» som en del (#1064).
- **Venter på systemet (#1064):** store stykker, stilk, bukett, blad og filet har tall i kildene, men koden leser dem ikke
  ennå. Limesaft låner 33 g fra sitronsaft, mens USDA har 44 g for lime.
- **Grønnsaker i volum:** «7 dl hakket squash» kunne vært «2 squash», men appen bytter ikke fra volum til antall ennå (#1064).

## Ny ingrediens

1. Se om vekten kom med fra Matvaretabellen (`get_ingredient`, feltet `mass`). Gjelder den hele varen, og er den rimelig?
2. Mangler den, let i USDAs fil. Raden må gjelde samme vare, og det må gå frem om skallet er med.
3. Legg FDC-id-en i `usdaWeightFoods.ts` og koblingen i `reserveWeights.ts`, og kjør `import-usda-weights`.
4. Finnes ingen av delene, kan vekten lånes fra en lignende vare med `propose_borrowed_weight`. En annen agent kontrollerer.
5. Sett hvordan varen kan deles, i [praktiske mengder](praktiske-mengder.md).
