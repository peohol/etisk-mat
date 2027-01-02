# Miljørevisjonen: sammenligningsgrunnlag og referanseverdier

2. januar 2027 · Etisk mat Kunnskap · Status: **utredning, ikke vedtatt metode** ([#1146](https://github.com/peohol/etisk-mat/issues/1146), punkt 1.2 og det faglige i 1.4)

Ingen formel, vekt eller sammenligningsgrunnlag er endret. Tallene står i [`kunnskap.json`](kunnskap.json) og regnes ut av
[`referanseverdier.py`](referanseverdier.py). Norske tall for enkeltvarer (punkt 1.5) leveres for seg i `norske-data.md` i samme mappe.

Merking: **[K]** har kilde, **[R]** er regnet ut her, **[S]** er vårt skjønn, **[N]** er et normativt valg som bare Peder kan ta.

## Kort svar

1. **Det finnes ikke ett riktig sammenligningsgrunnlag [K].** Per kg favoriserer mat med mye vann. Per kalori favoriserer olje og sukker og
   straffer grønnsaker.
2. **Grunnlaget er ikke avgjort.** To kandidater står likt til Devs simulering er ferdig: **kilo** som i dag, og **mengde mat**, målt som halvparten energi og halvparten vekt uten tilsatt vann [N].
   Samme grunnlag bør brukes på alle nivåer. Måltider regnes med tilbehør. Menyer sammenlignes per person og dag ved lik energi. Kilo og tall per porsjon vises som fakta ved siden av.
3. **Kalibreringen er det tydeligste problemet.** Verdens gjennomsnittlige mat får 30 poeng for vann og 76 for overgjødsling og forsuring i dag [R]. Skalaene er
   altså ikke sammenlignbare, selv om de veies sammen.
4. **Anbefalt fast målestokk:** verdens gjennomsnittlige kosthold gir 50 poeng på hver indikator [N]. Tallene fryses med formelversjonen, så nye
   oppskrifter aldri endrer skåren til de gamle.
5. **Osteomeletten er ikke et offer for kilogrunnlaget.** Den får 29 i dag og 27–34 med alle alternativene vi har regnet på. Årsaken er 95 g ost per porsjon.
6. **Mengde mat er ikke vist å være bedre enn kilo.** Uttynning med grønnsaker lønner seg mindre, men sukker og olje lønner seg mer. Ingen av dem oppfyller alle
   kravene i del 6. Rekkefølgen på rettene blir mye den samme (rangkorrelasjon 0,93 [R]). Felles kalibrering (punkt 4) er godt begrunnet uansett hvilket grunnlag som velges.

## 1. Tre spørsmål som må holdes fra hverandre

| Spørsmål | Hva slags spørsmål | Status |
|---|---|---|
| **Hvor mye belaster hele retten?** Sum av gram × belastning per gram | Fysisk beregning | Riktig prinsipp i dag. Svakhetene ligger i dataene |
| **Hva deles det på?** Kilo, kalorier, porsjon eller måltid | Hva retten sammenlignes med. Faget gir rammer, ikke svaret | Del 2 |
| **Hva er 0, 50 og 100?** | Normativt | Del 3 |

Det første kan vises uten å ta stilling til de to andre, for eksempel «1,3 kg CO₂e per porsjon».

## 2. Sammenligningsgrunnlag

### Hva forskningen sier

- **Valget endrer rekkefølgen.** Masset, Vieux og Darmon sammenlignet 373 matvarer per 100 g og per 100 kcal. De fant at ingen av dem er best til å
  finne bærekraftig mat. Per 100 g ble over 60 % av frukt og grønt regnet som bærekraftig, og ikke noe kjøtt, fisk eller egg. Per 100 kcal ble forskjellen mellom dyr og planter mye mindre
  ([2015](https://doi.org/10.1017/S1368980015000579)) [K, utdrag].
- **Masse er vanligst, men sier lite om nytten av maten.** McAuliffe, Takahashi og Lee deler studiene i nivåer fra ett næringsstoff til hele kostholdet
  ([2020](https://doi.org/10.1007/s11367-019-01679-7)) [K, utdrag].
- **FAO** anbefaler å oppgi resultatet per masse eller volum sammen med en ernæringsmessig enhet. Rapporten gjelder matvarer, ikke måltider
  ([2021](https://doi.org/10.4060/cb8054en)) [K, utdrag].
- **Poore og Nemecek** bruker ulike enheter for ulike varer: 1000 kcal for stivelse, 100 g protein for proteinkilder og kilo for frukt og grønt. De har ikke en felles enhet på tvers
  (tabell S1) [K, lest].
- **Store skåringssystemer for varer bruker vekt.** Clark m.fl. ga 57 000 produkter poeng per 100 g, der 100 er det verste produktet
  ([2022](https://doi.org/10.1073/pnas.2120584119)) [K, utdrag].
- **Verktøy for måltider bruker ett måltid.** NAHGAST (tysk storhusholdning) har grenser per lunsj: 800 g CO₂e, 1,25 m² og 640 l vann, med under 670 kcal
  ([Speck m.fl. 2020](https://doi.org/10.3390/su12031136), opprinnelig fra Lukas m.fl. 2016) [K, utdrag].
- **Kombinasjoner finnes, men uten felles standard.** Eaternity deler på en «Daily Food Unit», snittet av energi, protein, fett, vann og tørrstoff mot en tredel av dagsbehovet
  ([metode](https://eaternity.org/documentation/methodology/daily-food-unit)). Det er et firmas metode, og vi har ikke funnet den fagfellevurdert [K, utdrag].

### Alternativene

«Regnet» viser hva som skjer på våre retter (del 4).

| | Fordeler | Svakheter | Passer til |
|---|---|---|---|
| **A. Per kg råvare** (i dag) | Enkel. Uavhengig av antall porsjoner. Finnes for alle varer | Tørr og hermetisk vare får ulik dom over samme mat. Poteter og grønnsaker «tynner ut» ost og kjøtt. Kyllinggryte med mye tomat ser bedre ut enn kyllingen tilsier | Fakta om en råvare, og sammenligning innen én varegruppe |
| **B. Per kg ferdig mat** | Ligner det som ligger på tallerkenen | **Frarådes.** Mer vann i suppen gir bedre skår, og å koke inn sausen gir dårligere, uten at belastningen endres. Krever også anslag for vanntap | Ingenting hos oss |
| **C. Per energi** (500 kcal) | Vann og porsjonstall betyr ingenting. Riktig når to dager eller menyer skal mette like mye | Salsa faller fra 78 til 45 poeng, og agurk fra 85 til 47. Olje og sukker løfter skåren: 20 g rapsolje gir osteomeletten 5 poeng | Hele dager og menyer |
| **D. Per porsjon** | Fanger mengden, som A og C ikke gjør. Lett å forstå | En liten porsjon ser alltid bra ut. ADR 0037 avviste den fordi kilden bestemte antallet. Nå kontrolleres porsjonene mot [faste referanser](../portion-reference-1.0.0.md), men 400 og 800 kcal er begge godkjent, så feilen kan bli det dobbelte | Fakta ved siden av skåren |
| **E. Per komplett måltid** | Nærmest det folk faktisk velger mellom. Har støtte i måltidsverktøyene | Småretter, tilbehør og råvarer er ikke måltider. Flere retter ville skiftet skår når tilbehøret endres | Sammenligning av middager |
| **F. Mengde mat** (energi og vekt, halvt om halvt) | Demper de største utslagene av både A og C. Kan summeres fra råvare til uke | Arver noe av begge svakhetene: sukker, olje og hermetiske belgvekster lønner seg (del 4). Halvt om halvt er et valg, ikke et funn. Tar ikke hensyn til protein | Kandidat til skår på alle nivåer, sammen med A |

**Ernæringsjusterte enheter** (protein eller næringstetthet i nevneren) frarådes. Helseskåren måler næringen allerede, og etikkskåren slår sammen de to. Da ville
næring telt to ganger [S].

### Slik regnes F

Verdens gjennomsnittlige kosthold er målestokken for både mengden og belastningen (del 3). Da trengs ingen egne omregningstall.

```
mengde mat   = ½ · (kcal / 2260) + ½ · (gram / 1402)          1,0 = mengden i en gjennomsnittsdag som har tall
forholdstall = belastning / (referanse · mengde mat)          1,0 = som verdens gjennomsnittlige kosthold
```

Gram er spiselig råvare uten tilsatt vann, som i dag. Bare linjer som har tall for indikatoren, teller i både belastning og mengde.

**Regnet for hånd, klima i osteomeletten** (hele oppskriften): 110 g egg × 4,67 + 191 g ost × 23,88 + 4 g smør × 7,88 = 5,11 kg CO₂e. Mengden er ½ · (842 / 2260) + ½ · (305 / 1402) = 0,295.
Referansen er 4,90 kg for en hel mengde, altså 1,45. Forholdstallet er 5,11 / 1,45 = 3,5: tre og en halv ganger så mye som gjennomsnittsmat.

### Anbefaling per nivå

«Felles grunnlag» er kilo eller mengde mat, det som består simuleringen best. Begge deles på verdens gjennomsnittlige kosthold.

| Nivå | Skår 0–100 | Vises ved siden av |
|---|---|---|
| **Ingrediens** | Felles grunnlag, samme som i oppskriften | Per kg |
| **Oppskrift** | Felles grunnlag, for retten slik den er | Per porsjon, og hvilke ingredienser som bidrar mest |
| **Måltid** | Felles grunnlag, regnet fra alle linjene i rett og tilbehør. Aldri snitt av to skårer | Per person |
| **Uke og meny** | Sum per person og dag, sammenlignet ved lik energi. Aldri snitt av skårene | Sum per person og dag |

**Hva ingen av dem løser.** Skåren måler fortsatt hvor belastende maten er, ikke hvor mye man spiser. Dobles alt i oppskriften, er skåren lik. Det er riktig for en rett,
men ikke for en uke. Derfor trengs summen per person der. Dette er miljødelen av [#1050](https://github.com/peohol/etisk-mat/issues/1050).

## 3. Referanseverdier og omregning til 0–100

### Hvorfor dagens skalaer ikke kan sammenlignes

Hver indikator har sin egen kurve, satt ved skjønn ([ADR 0039](../../adr/0039-environment-eutrophication-acidification.md),
[ADR 0040](../../adr/0040-environment-water-scarcity.md)). Vi har satt verdens gjennomsnittlige kosthold inn i dem [R]:

| Indikator | Belastning per kg mat | Poeng i dag |
|---|---:|---:|
| Klima | 3,5 kg CO₂e | 57 |
| Areal | 7,6 m² | 50 |
| **Vann** | 20 000 L-ekv. | **30** |
| Overgjødsling og forsuring | 18 g PO₄e og 23 g SO₂e | 76 |
| Økotoksisitet | 40 CTUe | 63 |

Vann er altså strengest og overgjødsling mildest, uten at noen har bestemt det. Nullpunktet for vann, 75 100 L-ekv. per kg, er under 4 ganger gjennomsnittet. **6 av 43 varegrupper** i
Poore og Nemecek ligger over: nøtter, ost, olivenolje, lam, skalldyr fra oppdrett og storfe fra melkebesetninger. Blant dem kan skåren ikke skille, og mer ost i osteomeletten koster
ingenting i vanndelen.

### Hva kan være målestokk?

| Mulighet | Vurdering |
|---|---|
| **Våre egne oppskrifter** (persentiler) | **Frarådes.** Skåren ville endret seg når nye oppskrifter kommer til. Bestillingen utelukker det |
| **Beste og verste vare** (som Clark 2022) | Stabil, men én ekstrem vare bestemmer hele skalaen, og vanlige retter klemmes sammen i toppen |
| **Planetgrenser for mat** | Det faglig sterkeste målet på «bærekraftig», men finnes ikke for alle indikatorene, og måler ikke det samme som tallene våre (se under) |
| **Norsk kosthold** | Nært brukeren, men et høyt forbruk blir «normalt», og vi har ikke tall for alle indikatorene |
| **Verdens gjennomsnittlige kosthold** | **Anbefales.** Finnes for alle fem indikatorene i samme kilde og med samme metode som ingredienstallene. Endres ikke av våre oppskrifter |

**Hvorfor ikke planetgrensene.** EAT-Lancet setter maksimalt 5 Gt CO₂e per år for mat (4,7–5,4). Delt på 10 milliarder mennesker er det 1,4 kg per dag, mot ca. 5,4 i dag. Men
2019-tallet gjelder bare metan og lystgass, mens våre tall også har CO₂ fra drivstoff, transport og avskoging. Vanngrensen er i km³ forbrukt vann, ikke vektet for knapphet. For
knapphetsvektet vann, forsuring og økotoksisitet har vi ikke funnet noen grense for mat. Grensene kan derfor ikke plasseres på skalaen vår.
Tallene fra EAT-Lancet er ikke bekreftet i originalen.

### Tallene

Per person og dag i verden, 2009–11, 2494 kcal og 1480 g mat ved kjøp. Regnet to veier fra Poore og Nemecek [R]:

| Indikator | Nedenfra: vare for vare (brukes) | Ovenfra: verdens total | Sikkerhet |
|---|---:|---:|---|
| Klima | 5,4 kg CO₂e | 5,4 | Middels til høy |
| Areal | 11,8 m² | 16,4 (11,0 uten ekstra beite) | Middels. Beitearealet er usikkert |
| Knapphetsvektet vann | 31 000 L-ekv. | 29 000 | Middels for verden, lav for enkeltvarer |
| Forsuring | 36 g SO₂e | 37 | Middels |
| Overgjødsling | 28 g PO₄e | 26 | Middels |
| Økotoksisitet | 62 CTUe | – | Lav |

- Ovenfra er verdens total delt på 6,9 milliarder mennesker. De to veiene stemmer innen 7 % for alt unntatt areal. Der er totalen 39 % høyere, fordi kilden legger til 1 361 mill. hektar beite fra
  FAOSTAT. Tallet nedenfra er likevel riktig å bruke, for ingredienstallene har heller ikke dette beitet.
- En feil på 25 % i alle referansene flytter alle skårer 4 poeng samme vei og endrer nesten ikke rekkefølgen (rangkorrelasjon over 0,99) [R].
- Nedenfra dekker 2260 av 2494 kcal. Resten er skalert opp. Formelen i del 2 bruker de dekkede tallene direkte.
- Norske voksne ligger på rundt 5,2 kg CO₂e per 10 MJ ([studie av Norkost 3](https://doi.org/10.3389/fnut.2025.1485287)) [K, utdrag]. Det er 2,2 kg per 1000 kcal, det samme som verdenstallet vårt.
  Metodene er ulike, så det er bare en grov kontroll.
- **Økotoksisiteten er svakest.** Den bygger på franske varer, og rørsukker alene står for en fjerdedel. AGRIBALYSE skriver selv at tallene for egg og varer med egg er for lave på grunn av en feil.

### Foreslått omregning

Samme kurve for alle indikatorene, med forholdstallet fra del 2:

```
poeng = 100 / (1 + forholdstall)
```

| Belastning mot gjennomsnittet | En firedel | Halvparten | **Lik** | Det dobbelte | Fire ganger | Ti ganger |
|---|---:|---:|---:|---:|---:|---:|
| Poeng | 80 | 67 | **50** | 33 | 20 | 9 |

- **0 og 100 nås aldri,** bare nærmes. 100 er ingen belastning. Da finnes ikke gulv og tak, og mer ost gir alltid lavere skår.
- **En dobling koster 17 poeng rundt midten,** omtrent som i dag (15–20). Ytterst koster den mindre [R].
- **Brattheten betyr lite for rekkefølgen.** Vi prøvde tre, og rangkorrelasjonen var over 0,99 [R].
- **Fordelingen er ikke brukt til å velge kurven.** At midterste rett får 61, er et resultat.
- **Referansene er en del av formelversjonen.** De endres bare i en ny versjon, for eksempel når en datakilde byttes.
- **Norske tall må måles likt som referansen.** Da får norsk mat riktig utslag mot verdenssnittet, uten at målestokken flyttes.

**Avskoging og naturmangfold** er et risikotrinn, ikke en mengde, og kan ikke regnes om slik. Den beholdes uendret inntil videre. Derfor gjelder
«50 = gjennomsnittsmat» **hver av de andre indikatorene, ikke samlet skår**: gjennomsnittskostholdet får samlet 48, 52 eller 57 poeng når risikotrinnet er 40, 60 eller 80 [R]. En svakhet er at den veies etter vekt: salat «tynner ut» risikoen fra storfe.
Å veie den etter arealet hver ingrediens bruker, bør prøves [S].

## 4. Foreløpig utprøving

52 av 58 publiserte retter, regnet med klimabevis fra databasen til og med 02.01.2027. Seks er holdt utenfor fordi under 85 % av vekten hadde miljøtall, eller over 15 % manglet energi. Dev lager den endelige simuleringen.

| Rett | I dag | Kilo, ny kurve | Energi, ny kurve | **Mengde mat, ny kurve** |
|---|---:|---:|---:|---:|
| Grønnsaksuppe | 83 | 84 | 65 | **79** |
| Salsa | 78 | 77 | 45 | **69** |
| Karrigryte med potet | 70 | 68 | 71 | **70** |
| Falafel | 66 | 63 | 72 | **69** |
| Fiskesuppe med røkt laks | 59 | 56 | 34 | **48** |
| Italiensk kyllinggryte | 55 | 51 | 37 | **45** |
| Spagetti med laks | 54 | 49 | 58 | **54** |
| Lasagne | 52 | 48 | 47 | **48** |
| Frikadeller | 32 | 29 | 30 | **29** |
| Osteomelett (i basen) | 29 | 27 | 34 | **31** |
| Vanlig omelett: 2 egg, 25 g ost, 5 g smør | 41 | 36 | 39 | **37** |
| **Rangkorrelasjon med i dag** | – | 1,00 | 0,57 | **0,93** |

- **Ny kurve alene endrer nivået, ikke rekkefølgen.** Det er grunnlaget som flytter retter.
- **Mengde mat endrer skåren fra −12 til +7 poeng.** Ned går vannrike retter med fisk eller kylling. Opp går energitette planteretter.
- **Andelen energi er det følsomme valget.** Med 25, 50, 75 og 100 % energi er rangkorrelasjonen med i dag 0,98, 0,93, 0,79 og 0,57.
- **Å legge til mat med lav belastning løfter alltid skåren.** 200 g potet per porsjon gir osteomeletten 17 poeng i dag, 14 med kilo og ny kurve, 7 med energi og 11 med mengde mat.
- **Mengde mat bytter én svakhet mot en annen.** Tabellen viser hva som skjer når noe legges til hver porsjon i de 22 rettene med minst 350 kcal. Tallene er median endring, størst endring
  og antall retter som får mer enn 5 poeng [R]:

  | Tillegg per porsjon | I dag | Kilo, ny kurve | Energi, ny kurve | Mengde mat, ny kurve |
  |---|---:|---:|---:|---:|
  | 200 g agurk | +7,0 (16,2; 17) | +8,7 (14,4; 17) | −0,2 (3,3; 0) | +4,2 (8,6; 6) |
  | 200 g potet | +7,0 (16,2; 17) | +8,7 (14,6; 17) | +3,9 (7,5; 7) | +5,9 (10,6; 15) |
  | 20 g rapsolje | +0,1 (2,0; 0) | 0,0 (1,6; 0) | +3,8 (5,9; 7) | +2,2 (4,0; 0) |
  | 50 g sukker | +1,6 (5,3; 1) | +1,9 (4,4; 0) | +4,6 (7,1; 10) | +3,3 (6,0; 4) |

  For alle 52 rettene er utslagene større, fordi små tilbehør og salater får lite mat å fordele tillegget på: 50 g sukker gir da over 5 poeng i 22 retter med mengde mat, mot 4 i dag.
- **Hermetiske belgvekster kommer for godt ut med begge, og mest med kilo.** Med lik belastning og 2,5 ganger vekten får de 8–10 poeng mer enn tørre når forholdstallet er 0,5–2. Med kilo er det
  17–22, med energi 0. Det gjelder selve ingrediensen. I en rett er utslaget mindre [R].
- **Er det en feil at mer grønnsaker løfter skåren?** Det er et verdivalg [N]. Retten blir mindre belastende per mengde, men osten eller kjøttet er der fortsatt.
- **Samme linser, tørre eller hermetiske,** får i dag lik dom bare fordi vi bruker tallet for tørre linser på begge. Det er en datafeil, ikke en fordel ved kilo.

## 5. Funn om dataene

| Funn | Type | Betydning |
|---|---|---|
| **Vann fra de to kildene bør ikke blandes.** Begge bruker AWARE, så enheten er den samme. Men Poore og Nemecek regner verdenssnitt og antar at alt uttak forbrukes (tillegget s. 18), mens AGRIBALYSE gjelder det franske markedet. Det samme kostholdet gir 31 000 med den ene og 4 800 med den andre | Dataproblem | Bekrefter Devs funn. Ost: 180 851 mot 804. Smør får nesten full pott og fløte ikke. Velg én kilde, og sett «mangler» der den ikke har tall |
| **Snittene for vann er svært skjeve.** Lam: snitt 141 925, median 259. Storfe fra kjøttbesetninger: 34 733 og 441 | Dataproblem | Snittet er riktig for verdens samlede belastning, men sier lite om norsk lam. Median bør ikke brukes, for medianer summerer seg ikke til totalen. Regionale tall er løsningen |
| **Kraft regnes som grønnsaker.** Kylling-, fiske- og grønnsakskraft har tallet for «Other Vegetables» og teller med full vekt, selv om det meste er vann | Dataproblem | Løfter kikertgryten med potet fra 74 til 76. Regn kraft som vann og tørrstoff |
| **Ulike retter skåres på ulike indikatorer.** Kveite har bare klima, vann og økotoksisitet. Resten av vektene fordeles på dem | Metodevalg | Retten kan få høy skår fordi noe mangler. Skår med under for eksempel 70 % av vektene bør merkes «Foreløpig» [S] |
| **Eksporten `klimabevis.json` er fra 28.12.** Uten nyere tall får wokket biff 84 poeng lokalt, mot 32 med tallene i databasen | Bare lokalt | Må fornyes før Dev simulerer |

Biffen viser også en regel som bør prøves: Når en ingrediens mangler tall, antar formelen at den er som resten av retten. Mangler hovedråvaren, blir skåren meningsløs.

## 6. Forslag til Devs simuleringer

1. Alternativ A, C og F med dagens kurve og med den nye, og F med 25, 50 og 75 % energi. D og E for hovedretter, E med standardtilbehøret.
2. Krav til den endelige simuleringen. Vi har alt sett foreløpige tall, så de er ikke satt helt blindt. Kandidatene måles mot de samme kravene, og det som ikke består, skal stå i rapporten til Peder:
   - Tilsatt vann, innkoking, annet porsjonstall og doblet oppskrift: **0 poeng** endring.
   - 20 g olje eller 50 g sukker per porsjon: **høyst 5 poeng** opp for hovedretter. F klarer kravet for olje, men **ikke for sukker i 4 av 22 retter** (høyst 6,0) i vår utprøving.
     Kilo med ny kurve klarer det. F med 25 % energi bryter det i 1 rett.
   - Mer ost eller storfekjøtt i en plantebasert rett gir **alltid** lavere skår.
   - Tørre og hermetiske belgvekster med riktige tall for hver: **høyst 5 poeng** forskjell. Ved lik belastning bryter både F (8–10) og kilo (17–22) kravet for selve ingrediensen.
3. Vannkilden: bare Poore og Nemecek, bare AGRIBALYSE, og blandet som i dag.
4. Avskoging veid etter vekt, energi og areal.
5. Etikkgrensen på miljø under 15: hvor mange retter treffer den med ny kurve? Den er satt for dagens skala.
6. Minst to retter regnet for hånd fra kildetallene før koden kjøres.

## 7. Beslutninger for Peder

Legges fram samlet når simuleringene er klare.

**1. Hva skal miljøskåren sammenligne?**
Kilo og mengde mat står likt nå. Anbefalingen kommer når Dev har simulert dem mot kravene i del 6.
- **Kilo (som i dag):** enklest å forklare. Sukker og olje gir lite, men mye grønnsaker og poteter kan dekke over ost og kjøtt.
- **Mengde mat:** grønnsaker dekker over mindre, men sukker, olje og energitett mat kommer bedre ut. Vannrike retter med fisk og kylling går ned.

Verdivalget er om det skal telle positivt at en rett har mye grønnsaker, også når osten eller kjøttet er det samme.

**2. Hva skal 50 poeng bety?**
Anbefaling: verdens gjennomsnittlige kosthold, likt for klima, areal, vann, forsuring, overgjødsling og økotoksisitet. Konsekvenser:
- «Over 50» på en av disse betyr mindre belastning enn gjennomsnittsmat, ikke at maten er innenfor planetens tålegrense.
- **Det gjelder ikke samlet skår**, fordi avskogingsrisikoen har sin egen skala. Gjennomsnittskostholdet får samlet 48–57 poeng.
- De fleste skårer går litt ned, i snitt 3 poeng (regnet med mengde mat), og vann når ikke lenger null.
- Vekten hver indikator har i praksis, blir nærmere den vedtatte.

Alternativ: dagens kurver, der vann fortsatt når null.

Resten er data og teknikk som vi kan avgjøre selv innen vedtatt metode, med unntak av nye kilder.

## 8. Kilder og usikkerhet

- **Lest direkte:** Poore og Nemecek ([2018](https://doi.org/10.1126/science.aaq0216)) med tillegg og datasett, og AGRIBALYSE 3.2. Begge ligger i `sources/`.
- **Bare søkeutdrag:** alt merket «utdrag», og EAT-Lancet [2019](https://doi.org/10.1016/S0140-6736(18)31788-4) og [2025](https://doi.org/10.1016/S0140-6736(25)01201-2). Nettstedene er sperret i arbeidsmiljøet. Ingen av de
  foreslåtte tallene hviler på dem, men sitatene, og særlig tallene fra EAT-Lancet, bør kontrolleres før rapporten regnes som ferdig.
- **Kostholdet er fra 2009–11,** og ingredienstallene er globale snitt. Forskjeller under ca. 5 poeng bør ikke fremheves [S].
