# Passer miljødataene for mat kjøpt i Norge?

Punkt 1.5 i miljørevisjonen ([#1146](https://github.com/peohol/etisk-mat/issues/1146)), 2. januar 2027.
Bare utredning: ingen formel, vekt eller miljøtall i appen er endret. Tallene ligger i
[`norske-data.json`](norske-data.json). Tabellene under «Hva betyr det for skårene» lages av
`packages/impact/scripts/analyser-norske-miljodata.py`.

## Kort svar

1. **Dagens tall passer dårlig for svin, kylling, egg, laks, melk og ost.** Appen bruker et verdenssnitt.
   De norske overslagene ligger på omtrent 45–60 prosent av det for klima, men spennene er brede. Noe av
   forskjellen skyldes regnemåten og at soyaen regnes som avskogingsfri.
2. **For storfe og lam er forskjellen liten.** Norsk storfe fra melkebruk blir 26–37 kg CO₂e per kg
   mot 33 i appen, og lam 40–50 mot 40. Vi har ikke dekning for å si at de ligger under appens tall.
3. **Norsk betyr ikke uten importert fôr.** Halvparten av råvarene i kraftfôret er importert, og i
   laksefôret 92 prosent. De norske kjøtt-, melke- og laksetallene har med dette fôret.
4. **«Verste scenario» er ikke i bruk i dag.** Ingen ingrediens har mer enn ett tall per måling.
   Men hvis vi legger inn norske tall ved siden av dagens, vil regelen alltid velge det dårligste, og
   de norske tallene får ingen virkning.
5. **Anbefaling:** Bruk den opprinnelsen varen mest sannsynlig har i norske butikker, vektet etter
   salg og import, og vis spennet. Start med klima for de sju viktigste dyrevarene.

## Hva er feil, hva er datahull og hva er valg

**Dokumenterte feil**

- AGRIBALYSE skriver selv at tallene for egg og alle eggprodukter er feil og for lave. Appen bruker
  eggtallet for plantevern- og giftbelastning (61,4). Det bør merkes som usikkert til rettingen kommer.
- Vann hentes fra to kilder som ikke kan sammenlignes. Ost har 180 851 liter per kg fra Poore &
  Nemecek, mens samme type vare har omtrent 800 i AGRIBALYSE. Smør (AGRIBALYSE) får derfor
  859 liter, mens fløte og melk (Poore & Nemecek) får 19 786. Rekkefølgen mellom dem er ikke reell.
- Det samme gjelder klima for fisk: laks (13,6) kommer fra én kilde, torsk (12,0) og sild (2,7) fra en annen.

**Dataproblemer**

- Poore & Nemecek gir ett tall for hele verden. Vi fant bare tre tydelig norske studier i kildelisten deres.
- Gjennomsnittene trekkes opp av noen få svært høye verdier, særlig for vann. Lam har
  141 925 liter i snitt, men 259 i median.
- Avskogingsrisiko settes per matvaregruppe, uten å se på land. Alt storfe og lam får «høy», også
  norsk, islandsk og tysk.
- Norske tall mangler for knapphetsvektet vann og giftbelastning. Overgjødsling er oppgitt i en annen enhet.

**Valg som ikke er feil**

- Gjennomsnitt eller median.
- Verste, mest sannsynlige eller salgsvektet opprinnelse.
- Hvor mye risiko som skal tillegges importert soya som er sertifisert avskogingsfri.

## Norske klimatall

Kg CO₂e per kg spiselig vare i butikk. De norske tallene er våre egne overslag: vi har regnet om fra
slakt eller råvare og lagt til foredling, transport, emballasje og butikk fra Poore & Nemecek.
Regnestykkene står i JSON-filen.

| Vare | Appen i dag (snitt) | Median i samme kilde | Norsk overslag | Spenn | Sikkerhet |
|---|---|---|---|---|---|
| Melk | 3,2 | 2,6 | 1,8 | 1,4–2,1 | middels |
| Ost | 24 | 19 | 12 | 6,4–14 | middels |
| Egg | 4,7 | 4,2 | 2,8 | 1,1–4,3 | lav |
| Storfe, melkebruk | 33 | 34 | 33 | 26–37 | lav |
| Storfe, ammeku | 99 | 60 | 46 | 39–53 | lav |
| Lam | 40 | 41 | 45 | 40–50 | lav |
| Svin | 12 | 11 | 6,3 | 4,5–9,6 | lav |
| Kylling | 9,9 | 7,5 | 5,3 | 4,5–8,2 | middels |
| Laks | 14 | 7,9 | 6,2 | 4,8–6,6 | middels |

**Kjøtt er regnet om på to måter, og overslaget ligger midt mellom dem.** Kildene oppgir tall per kg slakt med bein.

| Vare | Med Nortura-rapportens proteintall | Med forholdet i Poore & Nemecek |
|---|---|---|
| Storfe, melkebruk | 28 | 37 |
| Storfe, ammeku | 39 | 53 |
| Lam | 40 | 50 |
| Svin | 5,1 | 7,6 |
| Kylling | 5,1 | 5,5 |

Den første måten forutsetter at 76–85 prosent av storfe-, lamme- og svineslaktet blir spiselig vare. Den andre bruker 59–63
prosent og er på samme grunnlag som tallene i appen. Utbyttet må leses i originalen før vi kan velge.

Den norske LCA-databasen gir for rå vare storfe 26, svin 4,5, kylling 4,5 og laks 6,6. For kjøtt er
det i nedre del av spennene. Den er ikke helt uavhengig, fordi den samler andre studier.

**Areal og forsuring per kg spiselig vare**

| Vare | Areal: app / median / norsk (m²) | Forsuring: app / norsk (g SO₂e) |
|---|---|---|
| Melk | 9,0 / 2,1 / 2,9 | 20 / 21 |
| Ost | 88 / 20 / 9,9 | 170 / 190 |
| Egg | 6,3 / 5,7 / 6,7 | 54 / 44 |
| Storfe, melkebruk | 43 / 26 / 33 | 340 / 410 |
| Svin | 17 / 13 / 11 | 140 / 24 |
| Kylling | 12 / 11 / 8,5 | 100 / 48 |
| Laks | 8,4 / 5,6 / 4,0 | 66 / 30 |

For areal er forskjellen stor for melk og ost og mindre for resten. For forsuring er melk, ost og storfe omtrent
like, mens svin og kylling ser mye lavere ut. Forsuringstallene for svin og laks er særlig usikre.

**Forbehold som trekker mot mindre forskjell**

- **Arealbruksendring fra soya** (utslipp når skog blir åker) er 42 prosent av klimatallet for kylling i Poore &
  Nemecek, 21 prosent for svin, 16 for egg og 10 for oppdrettsfisk. Nortura-rapporten regner den som en liten
  andel, fordi soyaen er sertifisert. Mye av den norske fordelen kan altså hvile på sertifiseringen. For de andre
  norske tallene vet vi ikke om den er med. Det står per tall i JSON-filen.
- Svin og egg ligger så vidt under de 5 prosent laveste i Poore & Nemecek (6,9 og 2,9). Det tyder på
  at regnemåten er ulik, ikke bare produksjonen. Franske tall for svin er 6,6–6,8.
- Poore & Nemecek regner metan strengere. I deres eget datasett gir dette 11 prosent høyere tall for melk
  og ost, 16 prosent for storfe og 21 prosent for lam enn en eldre regnemåte. De norske
  studiene bruker ulike utgaver. Kjøttrapporten bruker den nyeste, som regner
  metan lavere, så norske tall for drøvtyggere er trolig litt for lave i sammenligningen.
- Rapporten for Nortura finnes i to versjoner. Den første har omtrent 55 prosent høyere tall for storfe per kg
  protein. Vi bruker versjon 2. Den endret fordelingen for lam og omregningen til protein etter
  dialog mellom Nortura og Norilia.
- Egg spriker mest: 1,5 i Nortura-rapporten, 2,6 i en norsk artikkel som følger Poore & Nemecek, og 0,78–1,55 i
  andre norske studier den viser til. Spriket er ikke forklart.
- Kjøttallene fra Nortura er bestilt av bransjen, selv om NORSUS har regnet dem ut.
- De fleste norske tallene er hentet fra utdrag, fordi originalene ikke kan åpnes herfra.
  Bare TINE-tallet og metoden i den norske databasen er lest i originalen. **Ingen av overslagene
  bør inn i appen før de er kontrollert mot originalen.**

## Hva betyr det for skårene

Klimadelen av miljøskåren (0–100) for én ingrediens, med dagens formel:

| Vare | I dag | Med median | Med norsk overslag |
|---|---|---|---|
| Melk | 59 | 63 | 70 |
| Ost | 7 | 14 | 26 |
| Egg | 50 | 52 | 61 |
| Storfe, melkebruk | 0 | 0 | 0 |
| Lam | 0 | 0 | 0 |
| Svin | 25 | 29 | 43 |
| Kylling | 31 | 38 | 47 |
| Laks | 23 | 37 | 43 |

Klima teller 25 av 90. En endring på 20 poeng her flytter miljøskåren for ingrediensen omtrent 6 poeng.

For de 43 gruppene i Poore & Nemecek gir median i stedet for snitt omtrent 5 poeng høyere klima- og
arealskår og nesten samme rekkefølge. For **vann** blir skåren 29 poeng høyere i snitt, og
rekkefølgen endres mye (rangsamsvar 0,63). Vannskåren avhenger altså mest av hvilket tall vi velger,
ikke av maten.

## Hvor maten kommer fra

Norsk slakt og import i 2025 (SSB tabell 03551 og 08801). Andelene er omtrentlige, fordi slakt er
med bein og importen delvis er uten. Eksport er ikke trukket fra.

| Vare | Import, tonn | Norsk slakt, tonn | Importandel | Viktigste land |
|---|---|---|---|---|
| Storfe | 12 338 | 82 802 | ca. 13 % | Tyskland 42 %, Namibia 15 %, Danmark 15 %, Brasil 2 % |
| Svin | 2 973 | 131 744 | ca. 2 % | Finland, Tyskland |
| Kylling og annet fjørfe | 1 332 | 121 373 | ca. 1 % | Danmark, Nederland |
| Sau og lam | 959 | 21 807 | ca. 4 % | Island, New Zealand, Namibia |
| Ost | 20 693 | – | ca. 12–16 % (2024, kildene spriker) | Italia, Danmark, Tyskland |

Kjøttet i norske butikker er altså mest norsk, og svin og fjørfe nesten alltid. Av egg ble det importert
bare 2 395 tonn. Et verdenssnitt er feil utgangspunkt for disse varene.

For frukt, grønt og tørrvarer er det motsatt:

| Vare | Viktigste importland 2025 |
|---|---|
| Tomat | Spania 36 %, Nederland 26 %, Marokko 25 % (ca. 41 % av salget er norsk) |
| Paprika | Nederland 53 %, Spania 34 % |
| Salat, brokkoli og blomkål | Spania 87–90 % av importen, mest utenfor norsk sesong |
| Avokado | Peru 45 %, Chile 17 %, Spania 13 % |
| Mandler | USA 90 % |
| Ris | Thailand 31 %, Vietnam 15 %, India 12 %, Pakistan 11 % |
| Linser | Canada 63 %, Tyrkia 19 % |
| Olivenolje | Spania 50 %, Italia 30 % |

**Norsk drivhus er ikke automatisk best.** Norske drivhustomater ligger på 0,6–3,1 kg CO₂e per kg, avhengig av
oppvarmingen. Spanske tomater ligger på omtrent 0,5 ved gården, før transport. Norge vinner derimot på vann.

### Områder med lite vann

Knapphetsvektet vann i liter per kg, fra HESTIA (samme forskningsmiljø som Poore & Nemecek):

| Vare og land | Liter per kg |
|---|---|
| Tomat, Spania | 3 400 |
| Salat, Spania | 8 700 |
| Appelsin, Spania | 9 200 |
| Avokado, Peru | 64 000 |
| Mandler med skall, USA | 92 000 |
| Ris, Thailand / Vietnam / Pakistan | 13 000 / 82 000 / 278 000 |
| Linser, Canada | 190 |
| Hvete, Tyskland | 50 |

Landet betyr mer enn varen. HESTIA kan likevel ikke brukes uten kontroll: ris fra Spania står med
332 liter og ris fra Italia med 304 708, og det første er trolig et datahull.

## Importert fôr og avskoging

- **Kraftfôr 2024:** 51 prosent norske råvarer, men over 90 prosent av proteinråvarene er importert.
  Soya er omtrent 5–6 prosent av kraftfôret, mot over 10 prosent i 2013.
- **Laksefôr 2020:** 92 prosent importert, 21 prosent soyaproteinkonsentrat, det meste fra Brasil.
  Alt var sertifisert avskogingsfritt.
- **Soyabønner til Norge:** 70 prosent fra Brasil i 2024, 42 prosent i 2025. Canada økte fra 9 til 38 prosent.
- Sertifisering gjør ikke risikoen til null. CICERO mener forskjellen mellom sertifisert og vanlig soya
  ikke kan tallfestes sikkert. Norsk etterspørsel kan også skyve annen soya over i nyryddet land.

**Storfe:** DeDuCE, som appen allerede bruker, knytter 453 hektar avskoging i 2022 til norsk storfe, 134 til
tysk, 9 til namibisk og 1,39 millioner til brasiliansk. Norsk storfe blir omtrent 0,05 m² per kg
slakt (453 hektar delt på 86 090 tonn), mot rundt 1,3 i Brasil. Tallet gjelder avskoging i Norge, ikke fôret. Fôret endrer
likevel ikke bildet: brasiliansk soya gir omtrent 0,01 m² per kg bønner (117 340 hektar delt på ca. 120 millioner
tonn). Produksjonstallene for Brasil er omtrentlige. Nivået «høy» er satt ut fra Brasil og passer ikke for storfekjøtt i
norske butikker.

**Lam:** DeDuCE har ingen tall for sau eller lam. Både dagens «høy» og en eventuell nedsetting er skjønn.

Trinnet måler bare avskoging. Et lavere trinn betyr ikke at beite er bra for naturmangfoldet. «Moderat» for svin, kylling, egg, melk og laks virker rimelig så
lenge fôret inneholder brasiliansk soya.

Avskoging teller 20 av 90. Går storfe fra «høy» (40) til «moderat» (55), stiger miljøskåren for
ingrediensen omtrent 3 poeng.

## Gir «verste scenario» skjevhet?

Ikke i dag, fordi regelen aldri slår inn. Den ville gitt tre skjevheter hvis vi la inn flere tall:

1. **Norske tall ville ikke hatt noen virkning.** Kylling med 5,3 (norsk) og 9,9 (verden) regnes som 9,9.
2. **Godt undersøkte varer straffes.** Jo flere kilder, desto høyere blir det høyeste tallet.
3. **Sikkerheten synker av mer kunnskap.** I eksemplet over faller den fra 0,80 til omtrent 0,43,
   selv om vi vet mer enn før.

Opprinnelser som finnes samtidig i butikken, er variasjon og ikke usikkerhet. De bør vektes, ikke
konkurrere om å være verst.

## Kilder vi har vurdert

| Kilde | Innhold | Vilkår | Kan blandes med Poore & Nemecek? | Vurdering |
|---|---|---|---|---|
| Norsk LCA-database for mat (UiO, CICERO, SINTEF), 2025 | 98 matvarer, seks målinger, norsk salg og import | CC BY 4.0 for artikkelen, ikke bekreftet for databasen | Delvis. Går helt til tilberedt mat, vann er uten knapphet | **Førstevalg for norsk mat** |
| NORSUS for Nortura, 2024 | Kjøtt og egg | Uavklart | Delvis. Per kg slakt | God kontrollkilde, bestilt av bransjen |
| TINE 2024 | Rå melk | Uavklart | Delvis. Til gårdsport | God kontrollkilde |
| SINTEF 2020 og 2022 | Laks og villfisk | Uavklart | Delvis. Fordeler etter vekt | God kontrollkilde |
| HESTIA, 2026 | 98 plantevarer i 48 land, ikke Norge og ikke dyrevarer | CC BY 4.0 | Delvis. Nærmest i metode, men til gårdsport og med nyere metode | **Førstevalg for importert plantemat**, med kontroll |
| AGRIBALYSE 3.2 | Franske forhold | Åpen lisens | Nei for vann, delvis for klima | Behold som reserve, ikke bland i samme måling |
| RISE, norsk utgave | Ca. 750 matvarer, bare klima | Kjøpt lisens, enkelttall kan ikke vises videre | Delvis | Passer ikke en åpen app |
| Den store klimadatabase (Danmark) | 540 matvarer, bare klima | Fri bruk, lisensen er ikke bekreftet | Nei. Regner på følger av økt forbruk | Bare til sammenligning |

## Forslag til fremgangsmåte

1. **Gi hver ingrediens en opprinnelse:** norsk, importert (med land) eller blandet, med andeler fra salgs- og
   importstatistikk. Sier oppskriften eller varen noe annet, gjelder det.
2. **Regn et vektet tall.** Er opprinnelsen ukjent, brukes det som er vanlig i norske butikker, ikke det verste.
3. **Regn om til samme grunnlag først:** per kg spiselig vare i butikk, med samme metanregning.
4. **Ikke bland kilder innen samme måling** når tallene skal sammenlignes. Kan de ikke regnes om, vises hull.
5. **Importert fôr må være med** i hvert norsk tall. Uten det godkjennes ikke tallet.
6. **Sett avskogingsrisiko etter land og fôr,** ikke bare matvaregruppe. Soyafôr gir aldri «ubetydelig».
7. **Vis usikkerhet enkelt:** «Norsk, ca. 5,3 (4,5–8,2)» med to gjeldende siffer, og «Foreløpig» når spennet er stort.
   To varer med overlappende spenn skal ikke rangeres mot hverandre på klima alene.

Rekkefølge: klima for melk, ost, egg, svin, kylling, laks og storfe, så avskogingsrisiko for storfe og lam, så
importert frukt og grønt. Vann bør vente til én felles kilde er valgt.

## Beslutninger for Peder

| Spørsmål | Anbefaling | Konsekvens |
|---|---|---|
| **1. Hvilket tall skal gjelde når varen kan komme fra flere steder?** | Snittet av det som selges i Norge, i stedet for det verste | Norske tall får virkning. Svin, kylling, laks og ost får bedre miljøskår. Rødt kjøtt endres lite. |
| **2. Kan den norske LCA-databasen og HESTIA godkjennes som kilder?** | Ja, begge | Gratis. HESTIA har åpen lisens. For den norske er lisensen bekreftet for artikkelen, ikke for selve databasen, og må avklares først. Tallene kontrolleres mot originalen før bruk. Sier du nei, må vi beholde verdenssnittet. |
| **3a. Skal avskogingsrisiko for storfe følge landet?** | Ja, med fôret regnet inn | Norsk storfe går fra «høy» til «moderat», omtrent 3 poeng opp. Brasiliansk storfe blir værende høyt. |
| **3b. Skal lam settes ned på samme måte?** | Ja, men merket som skjønn | Omtrent 3 poeng opp. Det finnes ikke tall for lam i kilden, verken for dagens nivå eller for det nye. |

Gjennomsnitt eller median behandles i den andre delen av revisjonen (sammenligningsgrunnlaget).

## Ikke undersøkt eller ikke funnet

- Enkelttall for lam, tomat og de fleste grønnsaker i den norske databasen.
- Norske tall for overgjødsling i samme enhet som appen bruker.
- Hva hele oppskrifter ville fått i skår. Det hører til Devs simuleringer.
- Villfisk i samme kilde som laks, og reker. Frosne scampi til Norge kommer mest fra Vietnam og India.
