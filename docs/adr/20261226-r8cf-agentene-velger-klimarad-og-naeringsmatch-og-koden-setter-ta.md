# ADR 20261226-r8cf: Agentene velger klimarad og næringsmatch, og koden setter tallene

- Status: Akseptert
- Dato: 2026-12-26
- Bygger på: ADR 0107 (AGRIBALYSE som sekundærkilde), ADR 0185 (næringsrader i databasen), ADR 0130 og
  0131 (datalån), ADR 0178 («ikke aktuelt»), ADR 0180 (nye ingredienser i agentkøen), ADR 20261226-ggqg
  (én ingrediens-id)

## Kontekst

Pilot B ([#683](https://github.com/peohol/etisk-mat/issues/683)) stoppet på sju datahull som
kunnskapsagentene ikke kunne fylle, selv om tallene finnes i kilder vi alt har godkjent:

1. **Klima.** Agentene kunne bare velge en kategori hos Poore & Nemecek. AGRIBALYSE har egne rader for
   sennep, honning, lønnesirup og brunt sukker, men bare fjorten rader lå i repoet, og hver ny ingrediens
   måtte kobles i kode.
2. **Chiliflak.** Koden kjente ikke igjen ordet som tørket krydder, så regelen om at klima for tørket
   krydder er «ikke aktuelt», kunne ikke brukes.
3. **Næring.** En matvarekode ga alltid full sikkerhet, også når matvaren bare lignet. Et datalån fikk
   alltid lav sikkerhet, også når det var nøyaktig samme matvare.
4. **Kategori.** Nye ingredienser fra pipelinen havner ofte i «annet», og agentene kunne ikke rette det.

## Beslutning

1. **Hele AGRIBALYSE-tabellen for ingredienser ligger i repoet** (samme versjon, samme uttrekk og samme
   kontroll mot fasitverdier som før). `environment_candidates` søker i den, og `fill_gap` tar imot
   `agb:<kode>`. Tallene får samme sikkerhet (0,5) og de samme tre indikatorene som i ADR 0107. Ferdigretter,
   barnemat og is er utelatt, og det er også rader kilden selv merker med feil eller som har negative tall.
2. **Poore & Nemecek er fortsatt førstevalget.** Koden avviser likevel ikke en AGRIBALYSE-rad når P&N har et
   forslag, fordi like varer bør måles likt: vanlig sukker bruker AGRIBALYSE, og brunt sukker bør gjøre det
   samme. Agenten begrunner valget, og en uavhengig kontrollør vurderer det. En ingrediens har aldri tall
   fra begge kildene, for et hull som er fylt, kan ikke fylles på nytt.
3. **Agenten må si om næringen er fra samme matvare** (`match: same_food`) **eller en stedfortreder**
   (`match: proxy`). Koden, ikke agenten, regner ut sikkerheten: samme matvare beholder kildens, en
   stedfortreder får 60 % av den og aldri over 0,4. Det er satsen datalån alt hadde. En stedfortreder gir
   heller ikke vekt per stykk, og ingrediensens egen tetthet i FAO/INFOODS går foran stedfortrederens.
   Ingredienssiden sier hvilken matvare som er brukt.
4. **Uten merking gjelder det som gjaldt før:** eldre næringsrader er samme matvare, og eldre datalån er
   stedfortredere. Lån redaktøren legger inn, er fortsatt stedfortredere.
5. **Kategorien kan rettes når en ny ingrediens godkjennes.** Forslaget lagres først når kontrollen har
   godkjent det, overskriver aldri en redaktørs valg, og kan ikke flytte kjøtt, fisk, egg eller meieri ut av
   kategorien sin.
6. **Listen over tørket krydder er utvidet** med blant annet chiliflak. Det gjelder ikke varer navnet sier er
   ferske («Fersk gurkemeie»), og ikke løk- og hvitløkspulver, som har egne AGRIBALYSE-rader.

### Tillegg 26.12.2026 (#801)

Poore & Nemecek har fem tall, men miljøskåren bruker også økotoksisitet og avskogingsrisiko. De to kom fra
faste lister i koden som ikke ble utvidet, så 37 ingredienser manglet dem uten at det ble vist. For caprese
sto mozzarella, tomat og basilikum utenfor to av delskårene.

7. **Miljø er dekket når ingrediensen har klimatall og økotoksisitet** (`hasEnvironmentCoverage`). Ellers er
   det et åpent hull. Med et P&N-valg oppgir agenten derfor også AGRIBALYSE-raden økotoksisiteten hentes fra:
   `Cheese+agb:19590`. Dette endrer punkt 2: klimatallet kommer fortsatt fra bare én av kildene, men
   økotoksisiteten kommer alltid fra AGRIBALYSE, slik den alt gjorde for ingrediensene i koden.
8. **Avskogingsrisikoen følger av P&N-kategorien** etter den vedtatte rubrikken (ADR 0044/0076), både for
   ingrediensene i koden og for nye fyllinger. Har rubrikken ingen regel, mangler risikoen. Den gjettes ikke, og
   er ikke et hull i køen, fordi en agent ikke kan fylle den. Oppsummeringen til kontrolløren sier fra, og en
   test lister opp varene det gjelder ([#805](https://github.com/peohol/etisk-mat/issues/805)).
9. **Ingrediensene som manglet tallene, har fått dem i koden** (`environmentCompletion.ts`). Stedfortredere
   har lavere sikkerhet (0,5) og sier hvorfor. Skåringsformelen og vektene er uendret. Om en delskår skal
   vises når ingredienser uten tallet er en stor del av vekten, er en endring av metoden og ikke avgjort her.

### Tillegg 26.12.2026 (#805)

10. **Elleve varer har fått et trinn etter faglig vurdering og uavhengig kontroll i Kunnskap**, med de fem
    trinnene og verdiene som alt er vedtatt. Lav: banan, majones, dijonsennep, sterk og søt chilisaus. Moderat:
    avokado og brunt sukker. Ubetydelig: honning, lønnesirup, bakepulver og natron. Begrunnelsen står i saken
    og på hvert bevis. Banan, rørsukker og avokado er regler i rubrikken, så nye varer får samme svar. Kassava
    er fortsatt ikke vurdert.
11. **Beviset peker på kilden trinnet bygger på.** For brunt sukker er det arealbruksendringen i Poore &
    Nemecek, og for honning og lønnesirup AGRIBALYSE, fordi DeDuCE ikke gir grunnlag alene.

### Tillegg 28.12.2026 (#935)

12. **Cashewnøtter er forhøyet og rosiner lav**, vurdert av Kunnskap. Cashew er en regel på navnet, som avokado, fordi
    P&N-kategorien «Nuts» gjelder tempererte nøtter. Andre nøtter er som før.
13. **Trinnet i koden går foran det som ble lagret ved fyllingen** (`preferDbEvidence`). Fyllingen lagrer trinnet
    rubrikken ga den dagen, og en rettet regel ville ellers ikke virket. Uten et trinn i koden gjelder det lagrede.

Vurdert og valgt bort: å koble de fire AGRIBALYSE-radene i kode. Det ville løst denne piloten, men ikke
neste, og agentene ville fortsatt ventet på en utrulling for hver nye ingrediens.

## Konsekvenser

- Agentene kan lukke slike hull uten kodeendring. Tallene kommer fortsatt bare fra kilden via koden.
- AGRIBALYSE-rader kan ha uventede enkelttall. Brunt sukker («Sucre roux») har omtrent 32 ganger så høy
  økotoksisitet som hvitt sukker. Verktøyet viser derfor tallene og ber agenten sammenligne med nære rader.
- Skåringsformelen, vektene og kildelisten er uendret.
- Migrasjonen retter to eldre rader: næringen til pasta er samme matvare, og italiensk krydder bruker
  oregano som stedfortreder. Den legger også inn riktig kategori for de fire ingrediensene fra piloten, der
  ingen har rettet den før.
