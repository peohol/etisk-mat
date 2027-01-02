# Revisjon av miljøskåringen

2. januar 2027 · Bestilt av Peder ([#1146](https://github.com/peohol/etisk-mat/issues/1146)) · **Utredning. Ingen formel, vekt
eller sammenligningsgrunnlag er endret.**

| Fil | Innhold |
|---|---|
| Denne | Samlet rapport, anbefaling og spørsmål til Peder |
| [plan.md](plan.md) | Metodene og kravene, låst før resultatene |
| [simulering.md](simulering.md) | Alle tallene, laget av koden |
| [kunnskap.md](kunnskap.md) | Forskning om sammenligningsgrunnlag og referanser |
| [norske-data.md](norske-data.md) | Norske og importerte varer, fôr og avskoging |

## Kort svar

1. **Selve skåren regnes riktig,** men sikkerheten blir for lav i retter med mye vann (se del 2). I tillegg har noen varer feil tall, og målestokken er ujevn:
   verdens gjennomsnittsmat får 30 poeng for vann og 74–78 for forurensning.
2. **Klar anbefaling: ny målestokk,** der 50 poeng betyr «som verdens gjennomsnittsmat», likt for alle delene unntatt avskoging.
   Rekkefølgen på rettene blir nesten den samme.
3. **Svakere anbefaling: mål mot like mye mat** (halvt i vekt, halvt i energi) i stedet for per kilo. Det er et skjønn. Metoden er
   jevnere god, men gevinsten er liten til moderat, og kilo er best når folk spiser like mye i vekt.
4. **Prisen for like mye mat** er at sukker og olje lønner seg mer, og at den er vanskeligere å forklare.
5. **Dataene betyr minst like mye som metoden.** Vann kommer fra to kilder som ikke kan blandes, og kraft og hermetiske
   bønner har feil tall. Det kan rettes uten å endre metoden.
6. **Norske tall hjelper laks, kylling, svin og ost litt,** i det midterste overslaget høyst 5 poeng for en rett. Storfe og lam
   endres nesten ikke. Tallene må kontrolleres mot originalene før bruk.
7. **Osteomeletten får 29 i dag og 30 med forslaget.** Skåren skyldes 95 g ost per person, ikke kilogrunnlaget.

## 1. Slik virker det i dag

Skåren regnes i [`environmentV1.ts`](../../../packages/scoring/src/environmentV1.ts) og
[`recipeAggregateCommon.ts`](../../../packages/scoring/src/recipeAggregateCommon.ts).

| Steg | Hva som skjer |
|---|---|
| **Vekt** | Gram råvare som spises: uten bein, skall og lake, og med tørr vekt for ris, pasta og belgvekster. Fordamping og kokevann som helles av, regnes ikke |
| **Vann, salt og krydder** | Har ingen tall og holdes helt utenfor. Mer vann endrer derfor ikke skåren |
| **Svinn** | Svinn fram til butikken ligger i kildetallene. Skrell, panering som ikke fester seg og matsvinn hjemme er ikke med |
| **Tilberedning** | Strøm og gass hjemme er ikke med |
| **Belastning** | Sum av gram × belastning per kg, delt på vekten av varene som har tall |
| **Poeng** | En egen logaritmisk kurve for klima, areal, vann, forsuring, overgjødsling og giftstoffer. Avskoging er et risikotrinn fra 25 til 90 |
| **Samlet** | Klima 25, avskoging 20, areal 15, vann, forurensning og giftstoffer 10 hver. Summen er 90 og regnes om til 100 |
| **Manglende tall** | Varen regnes som snittet av resten av retten. Mangler en hel del, fordeles vekten på de andre delene. Sikkerheten går ned |
| **Geografi** | Ett tall per vare, for det meste verdenssnitt |

**Hvor skåren brukes:**

- Den teller 35 % i etikkskåren. Under 15 poeng gir den etikken et tak på 30. Ingen retter er der i dag.
- Etikkskåren teller 80 % og prisen 20 % i «Mest for pengene» og i menyforslagene. Setter brukeren miljø først, byttes
  etikkskåren i menyforslagene ut med en der miljø teller halvparten.
- Den kan også brukes direkte til filtrering og sortering. Hovedretter sammenlignes med standardtilbehøret.

**Stemmer dokumentasjon, kode og app?** Formelen, vektene og valgene i ADR 0037 og 0175 stemmer med koden. Modellen i denne
revisjonen gir appens skår for alle 66 retter og 28 måltider. Fire ting i tekst og visning stemmer ikke:

| Avvik | Betydning |
|---|---|
| Metodesiden sa at vi velger det dårligste av flere anslag og viser spennet. Ingen vare har mer enn ett tall per indikator, så regelen har aldri virket | Feil opplysning til leseren. **Teksten er rettet her** |
| «Miljø per porsjon» skal kunne vise vannforbruk, men ingen vare har det tallet, bare knapphetsvektet vann | Leseren ser aldri vann per porsjon |
| Delskåren heter «Vannbruk», men måler vannbruk vektet for hvor knapt vannet er | Misvisende navn |
| ADR 0037 avviste tall per porsjon fordi forfatteren bestemte antallet. Nå kontrolleres porsjonene | Begrunnelsen er svakere, men porsjoner mellom 400 og 800 kcal er fortsatt godkjent |

## 2. Hva er feil, og hva er valg?

**Beregningsfeil i skåren:** ingen funnet.

**Beregningsfeil i sikkerheten:** vann, salt og krydder har ingen miljøtall og skal holdes utenfor, men sikkerheten regner dem som
manglende tall. 11 av 66 retter består av mer enn 15 % slike varer. Linser og brun ris får 20 % sikkerhet på miljø, og ville fått
omtrent 70 % uten feilen. Rød linsesuppe er like lav. Under 20 % blir skåren «Foreløpig», og retten får ingen verdi i menyforslagene
når miljø settes først. Litt mer vann i oppskriften er altså nok. Funnet etter den første kontrollen.

**Feil i tekst og visning:** metodesiden (rettet), raden for vannforbruk og navnet «Vannbruk», se del 1.

**Dataproblemer:**

| Problem | Betydning |
|---|---|
| **Hermetiske bønner** har areal, forsuring og overgjødsling for tørre bønner, altså tre–fire ganger for mye | Vegansk chili får 3–4 poeng for lite |
| **Kraft** har tallene for grønnsaker, selv om det meste er vann | Kylling med safranris får 7 poeng for mye, fiskesuppen med laks også |
| **Vann fra to kilder.** Ost har 180 851 liter per kg, smør 859. Forskjellen skyldes kilden. For de samme varene er tallene fra Poore & Nemecek typisk ni ganger høyere enn fra AGRIBALYSE | Gjelder 46 av 66 retter. Brukes én kilde, endres skåren høyst 3 poeng (bare Poore & Nemecek) eller 10 (bare AGRIBALYSE). Med bare Poore & Nemecek mangler 17 av 66 retter vanntall for over 15 % av vekten |
| **Ett tall for hele verden.** Mellom beste og verste tidel av produsentene er spennet fra 13 poeng over til 8 under dagens skår, for en typisk rett | Forskjeller på noen få poeng mellom to retter sier lite |
| **Areal og forurensning mangler** for varer fra AGRIBALYSE, særlig fisk, avokado og kokosmelk | I 13 av 66 retter mangler de for over 15 % av vekten. For ovnsbakt torsk mangler de nesten helt |
| **Giftstoffer** er franske tall, og kilden sier selv at tallet for egg er for lavt | Den svakeste delen |

**Metodevalg:** hva vi deler på, hva 50 poeng betyr, at vann når null, vektene, hvordan manglende tall behandles, verdenssnitt eller
norsk salg, og snitt eller median.

## 3. Hva skal maten sammenlignes med?

Alle metodene er målt mot de samme kravene. Her er omregningen til poeng den samme for alle, så bare grunnlaget skiller dem. Tabellen bruker dagens data.

| Metode | Kan jukses med | Snudde par¹ | Følger ukens belastning² | Spart³ |
|---|---|---:|---:|---:|
| **A** Kilo råvarer (i dag) | Kraft, hermetikk og poteter | 8 | 0,78 | 28 % |
| **B** Kilo ferdig mat | **Vann:** opptil 29 poeng | 84 | 0,78 | 29 % |
| **C** Energi | **Olje og sukker:** opptil 20–22 poeng. Salat og brokkoli havner bak brødskiver med ost | 108 | 0,88 | 32 % |
| **D** Porsjon | **Antall porsjoner:** opptil 20 poeng | 201 | 0,78 | 28 % |
| **E** Helt måltid | **Antall porsjoner:** opptil 18 poeng | 217 | 0,81 | 29 % |
| **F2** Næringsindeks | Antall porsjoner. Teller næring to ganger, for den er også i helseskåren | 311 | 0,77 | 28 % |
| **Mengde mat** (F, halvt vekt og halvt energi) | Sukker og olje (mer enn A, mye mindre enn C) og poteter (mindre enn A) | 3 | 0,88 | 32 % |

¹ Retter med klart lavere belastning både per kilo og per kalori som likevel får dårligst skår, av 2 547 par.
² Rangkorrelasjon for 2 000 tilfeldige uker med like mye energi hver kveld. 1 er perfekt. Det gir C og mengde mat en fordel.
³ Lavere belastning enn snittet når man velger tidelen av ukene med best skår. Det beste mulige er 35 %.

B, D, E og F2 faller på kravene. C er god for uker der alle spiser like mye, men urimelig for salat, salsa og små retter.
Valget står mellom **kilo** og **mengde mat**.

**Ukene avhenger av hva folk spiser likt av.** Her er de to med rettede data:

| Likt hver kveld | Følger belastningen: kilo / mengde mat | Spart: kilo / mengde mat | Best mulig |
|---|---:|---:|---:|
| Energi | 0,79 / **0,88** | 28 % / **32 %** | 35 % |
| Porsjonene som de står | 0,78 / **0,83** | 36 % / **38 %** | 43 % |
| Halvt energi, halvt vekt | 0,89 / **0,92** | 34 % / **35 %** | 36 % |
| Vekt | **0,91** / 0,87 | **37 %** / 36 % | 39 % |

Gevinsten er altså 1–4 prosentpoeng i tre av fire oppsett, og kilo er litt best i det siste. **Det beste argumentet er at mengde mat
er jevnere:** 0,83–0,92, mot 0,78–0,91 for kilo. Ukene er uansett et svakt argument for hvordan én rett skal skåres, for en uke bør
regnes som en sum (se under).

**Kravene fra planen,** med rettede data. Tallet er antall brudd, og største utslag i poeng:

| Krav | Grense | Kilo | Mengde mat |
|---|---:|---:|---:|
| Kraft i stedet for vann | 2 | 0 av 25 | 0 av 25 |
| 30 g olje mer til fire | 2 | 0 av 72 (0,7) | **3 av 72 (2,7)** |
| 50 g sukker mer til fire | 2 | **1 av 72 (2,9)** | **1 av 72 (3,3)** |
| Snudde par | 0 | **6 av 2 581** | **7 av 2 581** |
| 20 g olje mer per person | 5 | 0 av 72 (1,8) | **2 av 72 (6,2)** |
| 50 g sukker mer per person | 5 | **1 av 72 (5,7)** | **2 av 72 (7,2)** |
| 200 g potet mer per person | 5 | **62 av 72 (17,7)** | **60 av 72 (15,2)** |
| Hermetiske i stedet for tørre bønner | 5 | **11 av 13 (13,8)** | **2 av 13 (6,9)** |

Begge holder kravene om vann, koketid, dobbel oppskrift, antall porsjoner, ventet rekkefølge og små endringer.

- **Ingen av dem består alt.** Mengde mat er klart best for hermetikk og litt bedre for potet. Kilo er best for olje og sukker.
- **To fordeler forsvant med rettede data.** Med dagens data bryter kilo kravet for kraft mer (11,7 mot 5,4 poeng) og har flere snudde
  par (8 mot 3). Det skyldtes feil tall, ikke metoden.
- **Halvt om halvt er et valg, ikke et funn.** Med 75 % vekt blir metoden nær dagens. Med 25 % gir olje og sukker over 5 poeng i 14
  og 11 retter (dagens data).

**Vurdering:** mengde mat er et forsvarlig valg med liten til moderat gevinst. Å beholde kilo med ny målestokk er også forsvarlig, og
enklere å forklare.

**Samme grunnlag på alle nivåer, bortsett fra uken:** ingrediens, rett og måltid kan bruke mengde mat. En uke skal ikke ha et
snitt av skårer. Der er summen per person og dag riktig, for den fanger også hvor mye man spiser.

## 4. Hva skal poengene bety?

- **Vann når null for tidlig.** 6 av 43 varegrupper får 0 poeng, blant dem ost, nøtter og olivenolje. Mer ost koster da
  ingenting i vanndelen.
- **Delene er ulikt strenge.** Gjennomsnittsmat får 57 for klima, 50 for areal, 30 for vann og 74–78 for forurensning.
- **Anbefalt omregning:** `100 / (1 + belastning mot gjennomsnittet)`. Halvparten av gjennomsnittet gir 67 poeng, likt gir 50 og
  det dobbelte gir 33. Skåren når aldri helt 0 eller 100, og nye oppskrifter flytter den aldri.
- **Prøvd alternativ:** en skala fra beste til verste tidel av varegruppene. Den får nye gulv og tak (6 % av rettene på 0 for
  giftstoffer) og gjør forurensning og giftstoffer for viktige.
- **Ny omregning alene endrer nivået, ikke rekkefølgen.** Den gjør ikke menyene bedre. Det er grunnlaget som gjør det.
- **Delenes reelle betydning endres lite.** Klima står for 34 % av forskjellene mellom rettene, mot 35 % i dag og en vekt på
  28 %. Forurensning går fra 11 til 15 %. Ny omregning er altså begrunnet med at poengene betyr det samme, ikke med at vektene
  treffer bedre.
- **Avskoging veies fortsatt etter kilo,** også med mengde mat. Delen teller 22 % av skåren, så vannrik mat kan fortsatt tynne ut
  risikoen der.
- **Samlet skår har ikke helt samme mening.** Avskoging har sin egen skala, så gjennomsnittskostholdet får 48–57 samlet.

Nivåene i appen får en enkel betydning for hver del: **God** (fra 65) er omtrent halvparten av gjennomsnittet eller mindre, og
**Lav** (under 40) er mer enn halvannen gang gjennomsnittet.

## 5. Passer tallene for mat kjøpt i Norge?

**Dårlig for noen viktige varer.** Appen bruker et verdenssnitt, mens kjøtt, melk og egg i norske butikker mest er norsk. Kunnskap
har laget norske overslag for klima, med importert fôr regnet med ([norske-data.md](norske-data.md)):

| Vare | Appen, kg CO₂e per kg | Norsk overslag (spenn) |
|---|---:|---:|
| Melk | 3,2 | 1,8 (1,4–2,1) |
| Ost | 24 | 12 (6,4–14) |
| Egg | 4,7 | 2,8 (1,1–4,3) |
| Svin | 12 | 6,3 (4,5–9,6) |
| Kylling | 9,9 | 5,3 (4,5–8,2) |
| Laks | 14 | 6,2 (4,8–6,6) |
| Storfe fra melkebruk | 33 | 33 (26–37) |
| Lam | 40 | 45 (40–50) |

**Hva det betyr for rettene:**

| Endring | I dag, størst utslag | Med mengde mat, størst utslag |
|---|---:|---:|
| Norske klimatall, midt i spennet | +5,4 (ovnsbakt laks) | +4,8 (ovnsbakt laks) |
| Lavest i spennet | +9,4 (speilegg) | +9,3 (speilegg) |
| Høyest i spennet | +5,0 (ovnsbakt laks) | +4,4 (ovnsbakt laks) |
| Moderat avskogingsrisiko for storfe | +1,5 (wokket biff) | +1,5 (wokket biff) |

- **Omtrent halvparten av rettene endres ikke,** og rekkefølgen er nesten lik. Osteomeletten går fra 29 til 34 i dag, og fra 30 til 34 med
  mengde mat.
- **Vi kan ikke si at norsk storfe eller lam er bedre enn appens tall.** Spennene ligger rundt dem.
- **Noe av fordelen for kylling og svin kan skyldes at soyaen er regnet som avskogingsfri.** Arealbruksendring fra soya er 42 % av
  klimatallet for kylling i kilden vår.
- **All ost er regnet som norsk her.** Omtrent 12–16 % er importert, og trolig mer av feta, mozzarella og parmesan. Smør hentes fra
  en annen kilde og er ikke endret.
- **Vann og giftstoffer** har ingen norske tall. For importert frukt, grønt og ris betyr landet mye for vannet.

**«Verste scenario» bør ikke brukes når en vare kan komme fra flere steder.** Regelen har aldri virket, for ingen vare har mer enn
ett tall. Med norske tall ved siden av dagens ville det dårligste alltid vunnet, og de norske fått ingen virkning. Varer som er godt
undersøkt ville også blitt straffet. Snittet av det som selges i Norge er riktigere.

**Målestokken skal fortsatt være verdens kosthold.** Da får norsk mat bedre skår bare når den faktisk belaster mindre.

**Snitt bør beholdes framfor median.** Bare snitt kan summeres til en samlet belastning, og referansen er også et snitt. Median for
vann alene gir en typisk rett 2 poeng mer, og median for alt gir 7.

## 6. Hva betyr anbefalingen for appen?

De nye kolonnene er regnet med rettede data, fordi dataene rettes samtidig (del 9).

| | I dag | Kilo, ny målestokk | Mengde mat |
|---|---:|---:|---:|
| Miljø: lav / middels / god | 4 / 28 / 34 | 5 / 37 / 24 | 5 / 38 / 23 |
| Typisk endring i miljøskår | | 3 poeng | 4 poeng |
| Retter som endres over 5 poeng | | 5 av 66 | 27 av 66 |
| Miljøskåren endres | | −11,9 til +1,9 | −13,6 til +3,9 |
| Etikk: lav / middels / god | 0 / 16 / 50 | 0 / 20 / 46 | 0 / 19 / 47 |
| Etikkskåren endres | | −5,1 til +0,8 | −5,9 til +1,6 |
| Like retter i topp ti, «Mest for pengene» | | 9 | 9 |
| Hovedretter med ny verdi i menyforslagene | | 10 av 40 | 9 av 40 |
| Hovedretter med ny verdi når miljø settes først | | 10 av 37 | 14 av 37 |

Færre retter får «God» fordi målestokken er ny, ikke fordi grunnlaget er mengde mat. Menyforslagene regner i trinn på 5, og ingen rett
flytter seg mer enn ett trinn.

**Mest ned med mengde mat:** retter med kraft, og vannrike retter med fisk og kylling. Kylling med safranris går fra 59 til 45,
fiskesuppe med røkt laks fra 67 til 56 og italiensk kyllinggryte fra 55 til 46.
**Litt opp:** tørr og mettende plantemat, som bruschetta (67 → 71).

## 7. Forklaringer i appen

Den største ingrediensen står for 67 % av klimagassene i en typisk hovedrett, og de to største for 87 %. Å nevne to
ingredienser er altså nok. Forslaget legger ikke til nye felter i oversikten, bare bedre ord der leseren allerede ser etter dem:

| Hva | Forslag |
|---|---|
| **Hva bidrar mest** | Én setning i forklaringen av miljøskåren: «Mest fra gulost (67 %) og mozzarella (22 %) av klimagassene» |
| **Hva den sammenlignes med** | «50 er som gjennomsnittsmat i verden», i samme forklaring. Bare med ny omregning |
| **Vannbruk** | Nytt navn: «Vannbruk der vann er knapt» |
| **Belastning per porsjon** | «Miljø per porsjon» beholdes. Raden for vannforbruk fjernes, siden den aldri har tall |
| **Usikkerhet** | «Tallene er gjennomsnitt. Forskjeller under 5 poeng betyr lite.» Mangler en del for mye av retten, nevnes det |

Navnet, setningen om bidrag og raden for vann avhenger ikke av metodevalget og kan gjøres først.

## 8. Spørsmål til Peder

| Spørsmål | Anbefaling | Hvis ja | Hvis nei |
|---|---|---|---|
| **1. Skal 50 poeng bety «som gjennomsnittsmat i verden»?** Det gjelder klima, areal, vann, forurensning og giftstoffer, ikke avskoging | Ja, godt begrunnet | Poengene betyr det samme for alle fem. Rekkefølgen på rettene blir nesten lik. Omtrent ti færre retter får «God» | Skåren er fortsatt strengere for vann enn for forurensning. Ost, nøtter og olivenolje får fortsatt 0 for vann, uansett hvor langt over grensen de er |
| **2. Skal vi sammenligne like mye mat, målt halvt i vekt og halvt i kalorier, i stedet for per kilo?** Forutsetter ja på 1 | Ja, men det er et skjønn | Vannrik mat, som poteter og hermetiske bønner, får mindre fordel av å veie mye. Til gjengjeld lønner sukker og olje seg litt mer, og skåren er vanskeligere å forklare. 27 av 66 retter endres over 5 poeng | Vi beholder kilo. Det er også et godt valg, og bare 5 retter endres over 5 poeng |
| **3. Når en vare kan komme fra flere land, skal vi bruke snittet av det som selges i Norge?** | Ja, ikke det dårligste tallet | Laks, kylling, svin, egg og ost kan få litt bedre skår, høyst omtrent 5 poeng for en rett. Det krever også ja på 4a | Norske tall får ingen virkning |
| **4a. Kan vi bruke den norske databasen over matens miljøavtrykk (Universitetet i Oslo m.fl.)?** | Ja, hvis lisensen tillater det | Gratis. Lisensen er bare bekreftet for artikkelen om databasen og avklares først. Alle tall kontrolleres mot originalen før de brukes. Du må da åpne noen nettsteder, og får oppskrift på det | Vi beholder verdenssnittet for kjøtt, melk, egg og laks |
| **4b. Kan vi bruke HESTIA, en åpen database over miljøavtrykket til planter fra mange land?** | Ja | Gratis, med åpen lisens. Importert frukt, grønt og ris kan få tall for riktig land. Noen tall er åpenbart feil, så hvert tall kontrolleres | Vi beholder verdenssnittet for importert plantemat |
| **5. Skal avskogingsrisikoen for storfe følge land og fôr?** | Ja. Godt støttet av kilden vi alt bruker | Norsk storfe går fra høy til moderat risiko: omtrent 3 poeng for varen, høyst 1,5 for en rett. Bare 3 av 66 retter endres. Storfe fra land med mye avskoging får fortsatt høy risiko | Norsk storfe regnes fortsatt som om det kom fra områder med mye avskoging |
| **6. Skal lam følge samme regel?** | Ja, men merket som skjønn. Kilden har ingen tall for lam | Omtrent 3 poeng for varen. Ingen av rettene har lam i dag | Lam blir stående på høy risiko, som også er skjønn |

Spørsmål 2 forutsetter ja på 1. Spørsmål 3 og 4a hører sammen. 4b, 5 og 6 kan besvares for seg.

## 9. Hvis svaret på spørsmål 1 er ja

1. **Rett dataene:** riktige tall for hermetiske belgvekster, og kraft som vann. Tørrstoffet i kraft er lite, og i fiske- og
   kyllingkraft skal det ikke ha grønnsakstall. Vann hentes bare fra Poore & Nemecek, som også referansen bygger på. Delskåren for
   vann merkes «Foreløpig» i de 17 rettene der mye av vekten da mangler tall.
2. **Ny formelversjon:** `environment@2.0.0` og `environment-recipe@2.0.0` med felles kode for ingrediens, rett og måltid.
   Referansene ligger i versjonen. Ny ADR som avløser grunnlaget i ADR 0037.
3. **Alt samtidig:** rettede data, ny formel og nye forklaringer rulles ut sammen, så skårene bare flytter seg én gang. Kunnskap
   regner fasiten på nytt.
4. **Rett sikkerheten:** vekten av varer uten miljøbelastning holdes utenfor også der. Det endrer ingen skårer, bare sikkerheten.
5. **Norske tall etterpå:** de krever avklart lisens og kontroll mot originalene, og bør ikke forsinke resten. Avskogingsrisiko for
   storfe og lam kan være med i første runde.
6. **Uker:** oppsummeringen og menyforslagene bruker summen per person og dag, ikke snittet av skårer. Det løser miljødelen av
   [#1050](https://github.com/peohol/etisk-mat/issues/1050). Dyrevelferd, helse og etikk blir igjen der.

**Regresjonstester:** mer vann, lengre koketid, dobbel oppskrift og flere porsjoner gir 0 endring i skåren, og mer vann gir 0 endring i sikkerheten. Mer ost eller storfe gir
alltid lavere skår. Verdens gjennomsnittskosthold gir 50 på hver
del. To retter er regnet for hånd. **Olje og sukker:** kravet var høyst 5 poeng. Mengde mat bryter det i noen få retter (høyst 7,2).
Sier Peder ja til spørsmål 2, godtas det bruddet, og testen settes til 7,5 så det ikke blir større. Med kilo er største utslag 5,7. De fleste av prøvene finnes allerede i
[`environment-study.test.ts`](../../../apps/web/src/lib/environment-study/environment-study.test.ts).

## Usikkerhet og begrensninger

- **Kontrollert av Kunnskap** med egen kode. De fikk de samme hovedtallene, og begrunnelsen for mengde mat ble svakere etterpå.
- **Kravene er ikke helt blinde.** De opprinnelige ble låst før resultatene, men forslaget og noen prøver kom til etterpå.
- **Referanserettene er satt sammen ved skjønn,** og lam og sjokolade er ikke med.
- **«Ukens belastning» er ett tall** der delene er veid med dagens vekter. Avskoging er ikke med i det.
- **Flere av studiene er bare lest som utdrag** ([kunnskap.md](kunnskap.md), del 8). Det gjelder også de fleste norske tallene. Bare
  prøvene i del 5 bruker dem.
- Forsuring og overgjødsling er bare prøvd samlet, slik appen viser dem.

## Kjøre på nytt

`pnpm miljo:utred simuler` lager [simulering.md](simulering.md) av de frosne filene og gir alltid samme tall. `pnpm miljo:utred
grunnlag` fryser grunnlaget på nytt fra dagens oppskrifter, og endrer alt. Grunnlaget her ble frosset etter at
`pnpm fasit:klimagrunnlag`, `fasit:prisgrunnlag` og `fasit:ingrediensgrunnlag` var kjørt lokalt mot databasen. De eksportene er
ikke lagret i repoet.
