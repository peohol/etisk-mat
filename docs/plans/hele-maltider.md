# Regler for hele måltider

1. januar 2027 · Etisk mat Kunnskap · **Forslag. Ingenting er tatt i bruk før Peder har svart.**

Det faglige grunnlaget for leveranse 5 i den [tekniske planen](maltidsplanlegging-teknisk.md): når en rett er en hel middag, hva
den ellers mangler, og hva som passer til. Hver regel er merket: **[V]** vedtatt før, **[K]** har kilde, **[S]** er vårt skjønn.

## Kort svar

- **Tre deler gjør en middag hel:** noe mettende, en proteinkilde og grønnsaker.
- **8 av 20 middagsretter har alle tre.** 11 til blir hele med ett eller to enkle tilbehør: ris, poteter, brød eller råkost.
  Karrigryten får grønnsaker, men har fortsatt lite protein, og det vises.
- **Skårene må regnes for hele måltidet**, med tilbehøret. Ellers sammenlignes en kyllingrett uten ris med en annen der risen er med.

## Valgene Peder må ta

| Valg | Anbefaling | Hva det betyr | Ulempe |
|---|---|---|---|
| **1. Skal appen legge til grønnsaker når retten har lite?** | **Ja, som et forslag brukeren kan ta bort.** | Gjelder 9 av 20 middager. Råkost av gulrot koster ca. 3 kr per person. Å kreve grønnsaker ville avvist vanlige retter som laksespagetti. Å la være gir menyer med lite grønt | Noen kroner og litt arbeid mer, og et forslag ikke alle ønsker |
| **2. Skal tilbehøret telle i skårene når hele middager sammenlignes?** | **Ja. Skåren på oppskriftssiden er som før.** | Formlene endres ikke. De brukes på hele tallerkenen | Samme rett får to skårer: kyllinggryten 59 i dyrevelferd på oppskriften og 72 i måltidet. Skåren stiger uten at dyrene har det bedre |
| **3. Kan agentene velge tilbehør etter reglene her, uten å spørre om hver rett?** | **Ja. Én foreslår, en annen kontrollerer.** | Gjelder også ris, poteter, brød og råkost uten egen oppskrift, og grensene i del 1 | En fast fullmakt: Peder ser ikke tilbehøret før det er i bruk. Den kan trekkes tilbake |

Valg 1 og 2 er verdivalg. Valg 3 er en ny fullmakt til agentene.

## 1. Hva mangler retten?

**Kilden [K].** Helsedirektoratet sier at måltider bør settes sammen av tre grupper for å være ernæringsmessig fullverdige, varme
eller kalde, og at hver gruppe gjerne kan være rundt en tredel av tallerkenen
([videregående skole](https://www.helsedirektoratet.no/retningslinjer/mat-og-maltider-i-skolen/del-3-mat-og-maltider-i-videregaende-skole/mat-og-drikketilbudet-bor-bygge-pa-helsedirektoratets-kostrad),
lest gjennom API-et 01.01.2027). Rådet er skrevet for skoler. At vi bruker det på middag hjemme, er vårt valg [S]. Anbefalingen er
fra 2015. Kilden oppgir ingen minstemengder per måltid, så grensene under er våre. 75 g grønnsaker er klart mindre enn en tredel av tallerkenen.

| Del | Hva som teller | Nok når retten har, per person [S] |
|---|---|---|
| **Mettende** | Poteter, grovt brød, grove kornvarer, fullkornsris og fullkornspasta [K]. Vi godtar også hvit ris, vanlig pasta og loff [S] | Minst 90 kcal, omtrent en halv vanlig porsjon. Panering, strø, brødsmuler i farse og mel til jevning teller ikke |
| **Protein** | Fisk, kjøtt, egg, ost og annet meieri, bønner, linser, kikerter [K]. Vi regner tofu og annen soya med [S] | Minst én slik kilde, og minst 10 % av energien fra protein |
| **Grønnsaker** | Grønnsaker, frukt og bær. Poteter og belgvekster teller i gruppene over, ikke her [K] | Minst 75 g, tre fjerdedeler av [Helsedirektoratets porsjon](https://www.helsedirektoratet.no/retningslinjer/mat-og-maltider-i-barnehagen/anbefalinger-for-mat-og-maltider-i-barnehagen/barnehagen-bor-servere-gronnsaker-og-frukt-eller-baer-hver-dag) på 100 g |

10 % er nedre ende av appens [dagsreferanse](../scoring/reference-intake-1.0.0.md) (10–20 %). Den gjelder kostholdet, ikke ett måltid, så
bruken her er skjønn.

**Slik brukes det**

1. **`completeFor` avgjør fortsatt om retten serveres alene [V].** Det handler om hvordan retten spises, ikke om den er næringsrik. Feltet og
   betydningen endres ikke.
2. **Har `completeFor` ikke middag, må noe til.** Delene over sier hva. Har retten litt mettende, men under 400 kcal, fylles det
   opp til én vanlig porsjon.
3. **Har `completeFor` middag, men for lite grønnsaker,** legger appen til grønnsaker som forslag (valg 1). Retten er fortsatt et helt måltid uten.
4. **Lite protein vises som opplysning.** Appen legger ikke til kjøtt, egg eller ost av seg selv.
5. **Ukjent er ikke «mangler».** Kan delene ikke regnes ut, står det «ikke vurdert».

Reglene gjelder middag først. De kan brukes på lunsj, med ett kjent unntak: osteomeletten er vedtatt som hel lunsj uten noe
mettende. Frokost og kveldsmat følger bare `completeFor`.

## 2. Hvilket tilbehør passer?

Gå nedover og stopp når plassen er fylt [S]:

1. **Det kilden foreslår.** Ett bestemt tilbehør i kilden er allerede en linje i oppskriften [V]. Da legges det ikke til en gang til.
   Er det mindre enn en vanlig porsjon, kan det fylles opp til én.
2. **Det retten tradisjonelt spises med,** i matkulturen den kommer fra eller på et norsk bord.
3. **Typen rett:** suppe får brød. Gryte og rett med saus får ris eller poteter. Fisk, kjøttkaker og annet stekt får poteter.
4. **Grønnsaker:** råkost av gulrot som standard, eller kål når kilden eller tradisjonen peker dit. Salat koster ca. 13 kr per person, gulrot ca. 3 og kål ca. 2.

**Alltid**

- Bare det som mangler, og høyst ett tilbehør per del.
- Én vanlig porsjon per person [V]: 55 g tørr ris (160 g kokt), 170 g poteter, 80 g brød eller 100 g grønnsaker.
- Tilbehøret må tåle de samme kravene som retten. Er middagen uten gluten, velges poteter eller ris, ikke brød. Allergener i én del gjelder hele måltidet.
- Med tilbehøret skal middagen være innenfor 400–800 kcal [V]. Retter som alt er vurdert som hele og har et godtatt avvik, får ikke noe lagt til for energiens skyld.
- **Hver rett har ett lagret standardtilbehør per del,** valgt av en agent og kontrollert av en annen. Det velges etter reglene her, aldri for å få
  bedre skår. Brukeren kan bytte det.
- Grovt brød og fullkorn foretrekkes når vi har tall for dem [K].

**To oppskrifter sammen** kan godkjennes når delene samlet fyller alle tre gruppene, energien er innenfor, og en agent har lest begge
fremgangsmåtene og funnet at tid, ovn og plater går opp. En annen kontrollerer. Endres en del vesentlig, vurderes den på nytt.
**Samlet tid er ukjent til den er kontrollert,** også med enkelt tilbehør. Den er aldri summen.

Dette erstatter vilkårene i del 3 av [kunnskapsplanen](kunnskapsgrunnlag-menymotor.md), som krevde grønnsaker *eller* belgvekster og ikke
skilte mellom det som må til og det som anbefales.

## 3. Hvordan skal tilbehøret telle i skårene?

**Problemet.** Dyrevelferd følger hvor stor del av energien som kommer fra dyr. Ris har ingen dyr, så skåren stiger når risen regnes med.

| Per person | Kylling | kcal | Dyrevelferd | Etikk |
|---|---:|---:|---:|---:|
| Italiensk kyllinggryte alene | 250 g | 368 | 59 | 61 |
| Samme gryte med ris | 250 g | 557 | 72 | 65 |
| Kylling i folie, der risen er en linje | 195 g | 473 | 73 | 66 |
| Kyllinggryten med **to** porsjoner ris | 250 g | 746 | 79 | 67 |

I dag skiller det 14 poeng i dyrevelferd mellom de to kyllingrettene. Med ris til begge skiller det ett.

**Anbefaling**

1. **Sammenlign hele måltider med hele måltider.** Regn næring, pris, klima, dyrevelferd og etikk fra alle ingrediensene i retten og tilbehøret, med
   dagens formler, som om tilbehøret var linjer i oppskriften. Aldri gjennomsnittet av to ferdige skårer.
2. **Oppskriftssiden viser rettens egen skår som før.** Et måltid får sin egen, merket med hva som er med: «med ris».
3. **Bare det lagrede standardtilbehøret brukes i rangeringen,** alltid med én vanlig porsjon. Siste rad viser hvorfor: en ekstra porsjon ris gir 7 poeng uten at et eneste dyr har det bedre.
4. **Appen bytter aldri tilbehør for å løfte en rett.** Et bytte kan flytte enkelte skårer 5–8 poeng: Kyllinggryten får 55 i miljø med ris og 60 med
   poteter, og lysingen 62 og 70.
5. **Tar brukeren bort eller bytter tilbehør, regnes måltidet på nytt** med det som faktisk er med, også merkingen. Uten råkosten faller etikken 2–5
   poeng, så den gamle skåren kan ikke bli stående.

**Det dette ikke løser.** Skåren måler andel, ikke mengde. Ved samme energi er det rettferdig. Er måltidene ulikt store, kan et stort måltid ha
mer fra dyr og likevel samme skår. Mengden kjøtt og fisk bør derfor vises ved siden av. Om selve skåren også bør se på mengden, er et
eget spørsmål om skåremodellen. Vi foreslår ingen endring nå, og menyene trenger ikke å vente på det.

## 4. Prøvd på rettene på nettstedet

20 av de 38 rettene er hovedretter til middag. Regnet med appens egen beregning 01.01.2027 (commit `ca55cd3`), per person. Råkost er 100 g gulrot, men
kål til frikadellene, fordi kilden foreslår rødkål. Brød er regnet som loff. I parentes: uten tilbehør.

**Hele middager uten tilbehør (8):** auberginepanne, fiskegryte, kikertgryte, kylling i folie, lasagne, pasta med spinat, pasta med svarte
bønner og ris med svarte bønner.

| Rett | Mangler | Legg til | kcal | Kroner | Dyrevelferd | Etikk |
|---|---|---|---:|---:|---:|---:|
| Italiensk kyllinggryte | mettende | ris | 557 (368) | 63 (62) | 72 (59) | 65 (61) |
| Lysing med urter | mettende | poteter | 437 (301) | 85 (79) | 85 (78) | 78 (73) |
| Rød linsesuppe | mettende | brød | 442 (238) | 13 (7) | 100 (100) | 82 (83) |
| Frikadeller | mettende, grønnsaker | poteter, kålråkost | 541 (378) | 49 (42) | 72 (61) | 64 (50) |
| Sprø laks med panko | mettende, grønnsaker | poteter, råkost | 670 (509) | 72 (63) | 62 (52) | 64 (51) |
| Frittata med asparges | mer mettende, grønnsaker | 40 g brød til, råkost | 452 (325) | 41 (35) | 83 (77) | 73 (67) |
| Laks med chilisaus og ris | grønnsaker (63 g) | råkost | 628 (603) | 47 (44) | 72 (70) | 66 (62) |
| Spagetti med laks | grønnsaker (22 g) | råkost | 673 (648) | 42 (39) | 71 (69) | 65 (61) |
| Koshary | grønnsaker (50 g) | råkost | 464 (439) | 13 (10) | 100 (100) | 84 (82) |
| Ris med tofu | grønnsaker (0 g) | råkost | 589 (564) | 29 (26) | 100 (100) | 75 (71) |
| Falafel | grønnsaker (29 g) | råkost | 567 (542) | 19 (17) | 100 (100) | 84 (82) |
| Karrigryte med potet | grønnsaker (15 g), lite protein | råkost | 462 (437) | 15 (12) | 100 (100) | 80 (77) |

Frittataen har alt 40 g brød per person, så den fylles opp til 80 g. Kilden foreslår frukt, som også fyller grønnsaksdelen. Retten er regnet med gulrot fordi vi ikke har tall for en bestemt frukt.

**Det prøven viser**

- **Reglene treffer det som alt er vurdert.** De seks rettene der det mettende mangler eller er for lite, er de samme seks som ikke er hele middager i `completeFor`.
- **Alle 12 havner mellom 400 og 800 kcal** med tilbehøret.
- **Grensen for mettende er lite følsom.** Når panering og brødsmuler holdes utenfor, har ingen av rettene mellom 1 og 101 kcal fra slike varer.
- **Grensen for grønnsaker betyr mer.** Med 60 g ville 8 retter trengt grønnsaker, med 100 g ville 10.
- **Protein målt i gram ble forkastet.** Et krav om 15 g ville stoppet fire belgvekstretter. Andelen på 10 % slår bare ut for karrigryten
  (9 % alene, 8 % med råkost).
- Få av dagens småretter gir en hel grønnsaksporsjon. Derfor trengs råkost uten oppskrift.

**Tre kombinasjoner av to eller flere oppskrifter.** Tidene er ikke kontrollert, så ingen er godkjent.

| Kombinasjon | kcal | Protein | Resultat |
|---|---:|---:|---|
| Rød linsesuppe og to bruschetta | 448 | 19 g | Fyller alle tre delene |
| Falafel, en halv tzatziki og en halv tabbouleh | 687 | 23 g | Fyller alle tre |
| Gulrotsuppe og osteomelett | 544 | 34 g | Mangler mettende, trenger brød |

## 5. Sikkerhet og svakheter

- Grensene 75 g, 90 kcal og 10 % er satt med kjennskap til de samme 20 rettene. De bør prøves på nye retter.
- Grønnsaker er målt i rå gram, og tomatpuré teller med sin egen vekt. Det gjør tallene litt usikre.
- Forskjeller på noen få poeng i skår er mindre enn usikkerheten og skal ikke fremheves.
- Loff er brukt i utregningen fordi grovt brød ikke finnes som ingrediens hos oss. Anbefalingen er grovt brød.
- Det er enklere å fylle delene enn å lage en god middag. Derfor leser agenten retten og avgjør hva som passer, og en annen kontrollerer.

## 6. Hva Dev trenger hvis Peder sier ja

| Behov | Hvem |
|---|---|
| Hvilken del hver ingrediens hører til. Kategoriene holder ikke: potet står som grønnsak, og tofu som «annet» | Kunnskap lager lista, Dev lager feltet |
| `servedWith` må skille mellom det retten **trenger** og det som **anbefales**, og gjelde et bestemt måltid | Dev |
| Hvert tilbehør må peke på en ingrediens med pris, klima og næring. I dag har det bare energi. «Salat eller andre grønnsaker» må bli en bestemt vare | Dev, Kunnskap velger varene |
| Tillegg til [ADR 20270101-h4x4](../adr/20270101-h4x4-standardporsjoner-ved-siden-av-kildens-antall.md) punkt 7 ved ja til valg 2. I dag teller «Passer med» bare i kontrollen | Dev |
| Grovt brød som ingrediens med alle tall | Kunnskap |
| Tilbehør på de tre rettene der vurderingen nå endres: laks med chilisaus får råkost, frittata får mer brød, og lasagne trenger ikke salat | Kunnskap, etter svaret |
| Håndregnet fasit for kyllinggryte med ris, frikadeller med poteter og råkost, og linsesuppe med bruschetta | Kunnskap, etter svaret |
