# Revisjon av miljøskåringen

2. januar 2027 · Bestilt av Peder ([#1146](https://github.com/peohol/etisk-mat/issues/1146)) · **Utredning. Ingen formel, vekt
eller sammenligningsgrunnlag er endret.**

| Fil | Innhold |
|---|---|
| Denne | Samlet rapport, anbefaling og spørsmål til Peder |
| [plan.md](plan.md) | Metodene og kravene, låst før resultatene |
| [simulering.md](simulering.md) | Alle tallene, laget av koden |
| [kunnskap.md](kunnskap.md) | Forskning om sammenligningsgrunnlag og referanser |
| `norske-data.md` ([PR 1151](https://github.com/peohol/etisk-mat/pull/1151)) | Norske og importerte varer. Rettes og kontrolleres av Kunnskap |

## Kort svar

1. **Dagens skår er brukbar, men har to metodesvakheter.** Den belønner mat som veier mye, og de seks delene måles med ulik
   strenghet. Verdens gjennomsnittsmat får 30 poeng for vann og 74–78 for forurensning.
2. **Anbefaling:** mål belastningen mot hva verdens gjennomsnittlige kosthold gir for **like mye mat**, målt halvt i vekt og
   halvt i energi. 50 poeng betyr «som gjennomsnittet», likt for alle delene unntatt avskoging.
3. **Gevinsten er tydelig, men moderat.** De beste ukemenyene etter skåren får 32 % lavere belastning enn snittet, mot 28 % i
   dag og 35 % som det beste mulige. De fleste retter flytter seg lite, og etikkskåren endres høyst 4 poeng.
4. **Den har en pris.** Sukker og olje lønner seg litt mer enn i dag.
5. **Dataene betyr minst like mye som metoden.** Vann kommer fra to kilder som ikke kan blandes, og kraft og hermetiske
   bønner er regnet feil. Det kan rettes uten å endre metoden.
6. **Osteomeletten får 29 i dag og 30 med forslaget.** Skåren skyldes 95 g ost per person, ikke kilogrunnlaget.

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
- Etikkskåren teller 80 % i «Mest for pengene» og er det menyforslagene rangerer etter. Setter brukeren miljø først, teller
  miljøskåren halvparten der.
- Den kan også brukes direkte til filtrering og sortering. Hovedretter sammenlignes med standardtilbehøret.

**Stemmer dokumentasjon, kode og app?** Formelen, vektene og valgene i ADR 0037 og 0175 stemmer med koden. Modellen i denne
revisjonen gir appens skår for alle 66 retter og 28 måltider. Fire ting stemmer ikke:

| Avvik | Betydning |
|---|---|
| Metodesiden sa at vi velger det dårligste av flere anslag og viser spennet. Ingen vare har mer enn ett tall per indikator, så regelen har aldri virket | Feil opplysning til leseren. **Teksten er rettet her** |
| «Miljø per porsjon» skal kunne vise vannforbruk, men ingen vare har det tallet, bare knapphetsvektet vann | Leseren ser aldri vann per porsjon |
| Delskåren heter «Vannbruk», men måler vannbruk vektet for hvor knapt vannet er | Misvisende navn |
| ADR 0037 avviste tall per porsjon fordi forfatteren bestemte antallet. Nå kontrolleres porsjonene | Begrunnelsen er svakere, men porsjoner mellom 400 og 800 kcal er fortsatt godkjent |

## 2. Hva er feil, og hva er valg?

**Beregningsfeil.** Formelen gjør det den skal. Disse varene har feil tall:

| Feil | Betydning |
|---|---|
| **Hermetiske bønner** har areal, forsuring og overgjødsling for tørre bønner, altså tre–fire ganger for mye | Vegansk chili får 4 poeng for lite |
| **Kraft** regnes som grønnsaker, selv om det meste er vann | Kylling med safranris får 7 poeng for mye, fiskesuppen med laks også |

**Dataproblemer:**

| Problem | Betydning |
|---|---|
| **Vann fra to kilder.** Ost har 180 851 liter per kg, smør 859. Forskjellen skyldes kilden. For de samme varene er tallene fra Poore & Nemecek typisk ni ganger høyere enn fra AGRIBALYSE | Gjelder 46 av 66 retter. Brukes én kilde, endres skåren høyst 3 poeng (bare Poore & Nemecek) eller 10 (bare AGRIBALYSE) |
| **Ett tall for hele verden.** Mellom beste og verste tidel av produsentene er spennet fra 13 poeng over til 8 under dagens skår, for en typisk rett | Forskjeller på noen få poeng mellom to retter sier lite |
| **Areal og forurensning mangler** for varer fra AGRIBALYSE, særlig fisk, avokado og kokosmelk | I 13 av 66 retter mangler en del for over 15 % av vekten. For ovnsbakt torsk mangler areal og forurensning nesten helt |
| **Giftstoffer** er franske tall, og kilden sier selv at tallet for egg er for lavt | Den svakeste delen |

**Metodevalg som ikke er feil:** hva vi deler på, hva 50 poeng betyr, vektene, verdenssnitt eller norsk salg, og snitt eller
median.

## 3. Hva skal maten sammenlignes med?

Alle metodene er målt mot de samme kravene. Her er omregningen til poeng den samme for alle, så bare grunnlaget skiller dem.

| Metode | Kan jukses med | Snudde par¹ | Følger ukens belastning² | Spart³ |
|---|---|---:|---:|---:|
| **A** Kilo råvarer (i dag) | Kraft, hermetikk og poteter | 8 | 0,78 | 28 % |
| **B** Kilo ferdig mat | **Vann:** opptil 29 poeng | 84 | 0,78 | 29 % |
| **C** Energi | **Olje og sukker:** opptil 20–22 poeng. Salat og brokkoli havner bak brødskiver med ost | 108 | 0,88 | 32 % |
| **D** Porsjon | **Antall porsjoner:** opptil 20 poeng | 201 | 0,78 | 28 % |
| **E** Helt måltid | **Antall porsjoner:** opptil 18 poeng | 217 | 0,81 | 29 % |
| **F2** Næringsindeks | Antall porsjoner. Teller næring to ganger, for den er også i helseskåren | 311 | 0,77 | 28 % |
| **Mengde mat** (F, halvt vekt og halvt energi) | Sukker, olje og poteter, men mindre enn C og A | **3** | **0,88** | **32 %** |

¹ Retter med klart lavere belastning både per kilo og per kalori som likevel får dårligst skår, av 2 547 par.
² Rangkorrelasjon for 2 000 tilfeldige uker med 600 kcal hver kveld. 1 er perfekt.
³ Lavere belastning enn snittet når man velger tidelen av ukene med best skår. Det beste mulige er 35 %.

B, D, E og F2 faller på kravene. C er god for uker der alle spiser like mye, men urimelig for salat, salsa og små retter.
Valget står mellom **kilo** og **mengde mat**:

| Prøve på hovedretter | Kilo, ny omregning | Mengde mat | Best |
|---|---:|---:|---|
| Kraft i stedet for vann, verste rett (bør være høyst 2) | 11,7 | 5,4 | Mengde mat |
| Hermetiske i stedet for tørre bønner, typisk (bør være 0) | 7,6 | 3,8 | Mengde mat |
| 200 g potet mer per person, typisk | 8,8 | 6,5 | Mengde mat |
| Følger ukens belastning | 0,78 | 0,88 | Mengde mat |
| Følger den også ved lik næring | 0,71 | 0,82 | Mengde mat |
| 50 g sukker mer per person: retter over 5 poeng, av 72 | 1 | 4 | Kilo |
| 20 g olje mer per person: retter over 5 poeng, av 72 | 0 | 2 | Kilo |
| Enkel å forklare | Ja | Litt vanskeligere | Kilo |

**Ingen av dem består alle kravene.** Mengde mat består ikke for kraft, og bryter sukkergrensen i fire retter (høyst 7,2
poeng). Kraften løses i dataene. Sukker og olje trekker samtidig ned helseskåren, så det lønner seg ikke samlet på samme måte.

Halvt om halvt er et valg, ikke et funn. Med 75 % vekt blir metoden nær dagens, med 25 % følger den ukens belastning litt
bedre (0,91), men da gir olje og sukker over 5 poeng i 14 og 11 retter.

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
- **Samlet skår har ikke helt samme mening.** Avskoging har sin egen skala, så gjennomsnittskostholdet får 48–57 samlet.

Nivåene i appen får en enkel betydning for hver del: **God** (fra 65) er omtrent halvparten av gjennomsnittet eller mindre, og
**Lav** (under 40) er mer enn halvannen gang gjennomsnittet.

## 5. Passer tallene for mat kjøpt i Norge?

**Denne delen er ikke ferdig.** Kunnskap retter de norske tallene etter egen kontroll, så virkningen av dem er ikke med her. Det de
mener står fast, er dette:

- Verdenssnittet passer dårlig for svin, kylling, egg, laks, melk og ost.
- **«Verste scenario» ville gjort norske tall virkningsløse,** for det dårligste tallet vinner alltid. Det rammer også varer som
  er godt undersøkt.
- Norske tall for knapphetsvektet vann og giftstoffer er ikke funnet.

**Snitt bør beholdes framfor median.** Bare snitt kan summeres til en samlet belastning, og referansen er også et snitt. Median for
vann alene gir en typisk rett 2 poeng mer, og median for alt gir 7.

## 6. Hva betyr anbefalingen for appen?

| | I dag | Mengde mat |
|---|---:|---:|
| Miljø: lav / middels / god | 4 / 28 / 34 | 5 / 36 / 25 |
| Etikk: lav / middels / god | 0 / 16 / 50 | 0 / 19 / 47 |
| Etikkskåren endres | | −4,0 til +1,6 |
| Like retter i topp ti, «Mest for pengene» | | 9 |
| Like retter i topp ti når miljø settes først | | 8 |

**Ned:** vannrike retter med fisk, kylling og svin, som italiensk kyllinggryte (55 → 45) og fiskesuppe med røkt laks (66 → 55).
**Opp:** tørr og mettende plantemat, som bruschetta (67 → 71) og pasta med pesto (53 → 59). Sukkerkake går også litt opp (61 → 64).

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

Legges fram etter uavhengig kontroll.

| Spørsmål | Anbefaling | Hvis nei |
|---|---|---|
| **1. Skal miljøskåren få ny målestokk?** | Ja: mengde mat, der 50 er som gjennomsnittsmat i verden. De fleste retter endres lite, og skåren følger ukens belastning bedre | Bare ny omregning gir riktigere vanndel, men samme rekkefølge på rettene. Uendret lar vann fortsatt nå null |

Spørsmål om norske tall, nye kilder og avskogingsrisiko etter land kommer når del 5 er kontrollert. De avhenger ikke av spørsmålet
over.

## 9. Hvis svaret er ja

1. **Rett dataene:** kraft som vann og litt tørrstoff, riktige tall for hermetiske belgvekster, og vann bare fra Poore &
   Nemecek, med «mangler» ellers. Referansen bygger på samme kilde.
2. **Ny formelversjon:** `environment@2.0.0` og `environment-recipe@2.0.0` med felles kode for ingrediens, rett og måltid.
   Referansene ligger i versjonen. Ny ADR som avløser grunnlaget i ADR 0037.
3. **Alt samtidig:** rettede data, ny formel og nye forklaringer rulles ut sammen, så skårene bare flytter seg én gang. Kunnskap
   regner fasiten på nytt.
4. **Uker:** oppsummeringen og menyforslagene bruker summen per person og dag, ikke snittet av skårer. Det løser miljødelen av
   [#1050](https://github.com/peohol/etisk-mat/issues/1050). Dyrevelferd, helse og etikk blir igjen der.

**Regresjonstester:** mer vann, lengre koketid, dobbel oppskrift og flere porsjoner gir 0 endring. Mer ost eller storfe gir
alltid lavere skår. 20 g olje eller 50 g sukker gir høyst 7,5 poeng i hovedretter. Verdens gjennomsnittskosthold gir 50 på hver
del. To retter er regnet for hånd. De fleste av prøvene finnes allerede i
[`environment-study.test.ts`](../../../apps/web/src/lib/environment-study/environment-study.test.ts).

## Usikkerhet og begrensninger

- **Kravene er ikke helt blinde.** De opprinnelige ble låst før resultatene, men forslaget og noen prøver kom til etterpå.
- **Referanserettene er satt sammen ved skjønn,** og lam og sjokolade er ikke med.
- **«Ukens belastning» er ett tall** der delene er veid med dagens vekter. Avskoging er ikke med i det.
- Flere av studiene er bare lest som utdrag ([kunnskap.md](kunnskap.md), del 8). Ingen av dem brukes i simuleringene.
- Forsuring og overgjødsling er bare prøvd samlet, slik appen viser dem.

## Kjøre på nytt

`pnpm miljo:utred simuler` lager [simulering.md](simulering.md) av de frosne filene og gir alltid samme tall. `pnpm miljo:utred
grunnlag` fryser grunnlaget på nytt fra dagens oppskrifter, og endrer alt. Grunnlaget her ble frosset etter at
`pnpm fasit:klimagrunnlag`, `fasit:prisgrunnlag` og `fasit:ingrediensgrunnlag` var kjørt lokalt mot databasen. De eksportene er
ikke lagret i repoet.
