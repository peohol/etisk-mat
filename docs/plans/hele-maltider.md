# Regler for hele måltider

1. januar 2027 · Etisk mat Kunnskap · **Vedtatt.** Peder sa ja til alle tre valgene 01.01.2027, med presiseringer
([ADR 20270101-ws1v](../adr/20270101-ws1v-hele-maltider-tilbehor-teller-nar-maltider-sammenlignes-og-a.md)). Mengdegrensene er prøvd på
ti nye middager uten uenighet (del 6).

Det faglige grunnlaget for leveranse 5 i den [tekniske planen](maltidsplanlegging-teknisk.md): når en rett er en hel middag, hva
den ellers mangler, og hva som passer til. Hver regel er merket: **[V]** vedtatt før, **[K]** har kilde, **[S]** er vårt skjønn.

## Kort svar

- **Tre deler gjør en middag hel:** noe mettende, en proteinkilde og grønnsaker. Uten ris, poteter eller brød kan den også være hel, når
  den ellers metter nok.
- **Vi skiller mellom det som må til og det som anbefales.** Poteter til frikadellene må til for at det skal være en middag. Brokkoli til laksen er et
  råd brukeren kan fjerne eller bytte.
- **8 av 20 middagsretter trenger ingenting.** De 12 andre har fått et standardtilbehør og godkjente alternativer (del 4). Alle 12 blir hele.
- **Skårene regnes for hele måltidet** når måltider sammenlignes. Oppskriftssiden viser rettens egne skårer som før.

## Det Peder har bestemt

| Spørsmål | Svar |
|---|---|
| **Grønnsaker når retten har lite** | Legges til som standard. Brukeren kan enkelt fjerne eller bytte dem. Gulrotråkost skal ikke bli standard overalt. Plantebasert protein kan også foreslås når retten har lite protein og det passer |
| **Skårer når hele måltider sammenlignes** | Tilbehøret teller i alle relevante beregninger, også «Mest for pengene». Rangeringen bruker standardtilbehøret. Brukerens eget måltid bruker det som faktisk er valgt |
| **Hvem velger tilbehøret** | Agentene har fast fullmakt etter reglene her, med uavhengig kontroll. Hver rett kan ha flere godkjente alternativer, og ett er standard |
| **Mengdegrensene** | Veiledende inntil videre. En middag kan være hel uten en egen stivelsesrik del |

Om skårene bør måle mengde og ikke bare andel, vurderes for seg i [#1050](https://github.com/peohol/etisk-mat/issues/1050). Det skal ikke forsinke måltidene.

## 1. Hva mangler retten?

**Kilden [K].** Helsedirektoratet sier at måltider bør settes sammen av tre grupper for å være ernæringsmessig fullverdige, varme
eller kalde, og at hver gruppe gjerne kan være rundt en tredel av tallerkenen
([videregående skole](https://www.helsedirektoratet.no/retningslinjer/mat-og-maltider-i-skolen/del-3-mat-og-maltider-i-videregaende-skole/mat-og-drikketilbudet-bor-bygge-pa-helsedirektoratets-kostrad),
lest gjennom API-et 01.01.2027). Rådet er skrevet for skoler. At vi bruker det på middag hjemme, er vårt valg [S]. Anbefalingen er
fra 2015. Kilden oppgir ingen minstemengder per måltid, så grensene under er våre. 75 g grønnsaker er klart mindre enn en tredel av tallerkenen.

| Del | Hva som teller | Veiledende grense, per person [S] |
|---|---|---|
| **Mettende** | Poteter, grovt brød, grove kornvarer, fullkornsris og fullkornspasta [K]. Vi godtar også hvit ris, vanlig pasta og loff [S] | Minst 90 kcal, omtrent en halv vanlig porsjon. Panering, strø, brødsmuler i farse og mel til jevning teller ikke |
| **Protein** | Fisk, kjøtt, egg, ost og annet meieri, bønner, linser, kikerter [K]. Vi regner tofu og annen soya med [S] | Minst én slik kilde, og minst 10 % av energien fra protein |
| **Grønnsaker** | Grønnsaker, frukt og bær. Poteter og belgvekster teller i gruppene over, ikke her [K] | Minst 75 g, tre fjerdedeler av [Helsedirektoratets porsjon](https://www.helsedirektoratet.no/retningslinjer/mat-og-maltider-i-barnehagen/anbefalinger-for-mat-og-maltider-i-barnehagen/barnehagen-bor-servere-gronnsaker-og-frukt-eller-baer-hver-dag) på 100 g |

**Grønne erter,** friske eller frosne, regner vi som grønnsak [S]. Proteinet i dem teller med i de 10 prosentene. Tørkede erter er belgvekster.

10 % er nedre ende av appens [dagsreferanse](../scoring/reference-intake-1.1.0.md) (10–20 %). Den gjelder kostholdet, ikke ett måltid, så
bruken her er skjønn.

**Må til, eller anbefales?**

| | Når | For brukeren |
|---|---|---|
| **Må til for å servere retten som middag** | Retten er ikke en middag alene (`completeFor` har ikke middag) | Hører med. Kan byttes |
| **Anbefales av hensyn til næring** | Retten kan serveres alene, men har lite grønnsaker eller protein. Grønnsaker til en rett som også trenger noe mettende, er også en anbefaling | Er med som standard. Kan byttes eller fjernes, uten advarsel |

**Slik brukes det**

1. **`completeFor` avgjør fortsatt om retten serveres alene [V].** Det handler om hvordan retten spises, ikke om den er næringsrik.
2. **Hel uten stivelse [V].** En rett uten ris, poteter, brød eller lignende kan være en hel middag. Retten selv må ha minst 400 kcal og veie minst 300 g ferdig
   (nedre grenser i [porsjonsreferansene](../scoring/portion-reference-1.0.0.md)). Protein (10 % av energien) og grønnsaker (75 g) kan komme fra det anbefalte tilbehøret [S].
   Trengs grønnsakene for å nå energien eller vekten, hører de til det som må til. Er retten hel, settes middag i `completeFor`, og appen skal ikke si at noe mettende mangler.
3. **Ellers må noe mettende til.** Har retten litt fra før, men under 400 kcal, fylles det opp til én vanlig porsjon.
4. **Lite grønnsaker:** appen legger til grønnsaker som standard. Retten er fortsatt en middag uten.
5. **Lite protein:** velg først et tilbehør som løser begge deler, som erter. Ellers kan bønner, linser, kikerter eller tofu foreslås når det passer i retten.
   Appen legger aldri til kjøtt, fisk, egg eller ost av seg selv. Passer ingenting, vises det som en opplysning.
6. **Grensene er veiledende.** Agenten kan fravike dem med en begrunnelse, og kontrolløren vurderer den.
7. **Ukjent er ikke «mangler».** Kan delene ikke regnes ut, står det «ikke vurdert».

Sprø laks med panko viser punkt 2: Den har 509 kcal, men bare rundt 165 g mat. Da må poteter til.

Reglene gjelder middag først. De kan brukes på lunsj. Osteomeletten er vedtatt som hel lunsj uten noe mettende. Frokost og kveldsmat følger bare `completeFor`.

## 2. Hvilket tilbehør passer?

**Standardvalget** finnes ved å gå nedover og stoppe når plassen er fylt [S]:

1. **Det kilden foreslår.** Ett bestemt tilbehør i kilden er allerede en linje i oppskriften [V]. Da legges det ikke til en gang til.
   Er det mindre enn en vanlig porsjon, kan det fylles opp til én.
2. **Det retten tradisjonelt spises med,** i matkulturen den kommer fra eller på et norsk bord.
3. **Typen rett:** suppe får brød. Gryte og rett med saus får ris eller poteter. Fisk, kjøttkaker og annet stekt får poteter.

**Passer flere like godt, veies de slik Peder har bestemt [V]:** smak og matkultur, hva retten mangler av næring, variasjon mellom rettene, lite svinn, pris
og arbeid. For grønnsaker betyr det i praksis:

- Ikke det retten alt har mye av. Tomatsaus får noe annet enn tomat.
- Noe friskt til det stekte og fete, noe som kan vendes inn i gryte og saus.
- Ingen grønnsak er standard på mer enn en fjerdedel av rettene som får grønnsaker.
- Frosne erter og kål gir lite svinn. Salat er dyrest og holder kortest, og er derfor bare et alternativ.

**Flere alternativer [V]**

- Hver del har høyst ett standardvalg og gjerne to til fire godkjente alternativer. Alternativene skal passe like naturlig, ikke bare være mulige.
- Er retten uten gluten, skal minst ett alternativ til det mettende også være det.
- Hvert alternativ skal gi et måltid som oppfyller de samme reglene som standardvalget.
- Standardvalget velges aldri for å få bedre skår.

**Alltid**

- Bare det som mangler, og høyst ett tilbehør per del.
- Én vanlig porsjon per person: 55 g tørr ris (160 g kokt), 170 g poteter, 80 g brød eller 100 g grønnsaker [V], 75 g tørr pasta (195 g kokt, Matvaretabellens porsjon,
  etter [ADR 0184](../adr/0184-linjer-uten-mengde-etter-regel.md) punkt 8) [V], eller ett pitabrød på 75 g (vekten fra Matvaretabellen, antallet er skjønn) [S].
  **Halv porsjon grønnsaker** når retten alt har minst 50 g [S].
- Tilbehøret må tåle de samme kravene som retten. Allergener i én del gjelder hele måltidet.
- Med tilbehøret skal middagen være innenfor 400–800 kcal [V]. Retter som alt er vurdert som hele og har et godtatt avvik, får ikke noe lagt til for energiens skyld.
- Grovt brød og fullkorn foretrekkes når vi har tall for dem [K].
- Brukeren ser ett forslag, ikke en liste. Alternativene vises først når brukeren vil bytte.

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

**Regler [V]**

1. **Sammenlign hele måltider med hele måltider.** Regn næring, pris, klima, dyrevelferd og etikk fra alle ingrediensene i retten og tilbehøret, med
   dagens formler, også i «Mest for pengene», som om tilbehøret var linjer i oppskriften. Aldri gjennomsnittet av to ferdige skårer.
2. **Oppskriftssiden viser rettens egen skår som før.** Et måltid får sin egen, merket med hva som er med: «med ris».
3. **Bare standardtilbehøret brukes i rangeringen,** med mengden i del 4. Siste rad viser hvorfor: en ekstra porsjon ris gir 7 poeng uten at et eneste dyr har det bedre.
4. **Appen bytter aldri tilbehør for å løfte en rett.** Et bytte kan flytte enkelte skårer 5–8 poeng: Kyllinggryten får 55 i miljø med ris og 60 med
   poteter, og lysingen 62 og 70.
5. **Tar brukeren bort eller bytter tilbehør, regnes måltidet på nytt** med det som faktisk er med, også merkingen. Uten grønnsakene faller etikken
   inntil 7 poeng, så den gamle skåren kan ikke bli stående.

**Det dette ikke løser.** Skåren måler andel, ikke mengde. Ved samme energi er det rettferdig. Er måltidene ulikt store, kan et stort måltid ha
mer fra dyr og likevel samme skår. Mengden kjøtt og fisk bør derfor vises ved siden av. Om selve skåren bør endres, vurderes i
[#1050](https://github.com/peohol/etisk-mat/issues/1050), og menyene venter ikke på det.

## 4. Tilbehør til rettene på nettstedet

20 av de 38 rettene er hovedretter til middag. Regnet med appens egen beregning 01.01.2027 (commit `293e435d`), per person, med standardvalget. I parentes: uten tilbehør.
Alle tall for alternativene er også regnet ut, og alle gir en hel middag. Brød er regnet som loff.

**Trenger ingenting (8):** auberginepanne, fiskegryte, kikertgryte, kylling i folie, lasagne, pasta med spinat, pasta med svarte
bønner og ris med svarte bønner.

**Må til for at retten skal være en middag**

| Rett | Standard | Alternativer | Hvorfor |
|---|---|---|---|
| Italiensk kyllinggryte | ris | pasta, poteter, brød | Tomatsaus trenger noe som tar den opp. Ris er lettest til en saktekoker |
| Lysing med urter | poteter | ris, brød | Vanlig til hvit fisk. Salaten er alt i retten |
| Rød linsesuppe | brød | pitabrød, ris | Suppe får brød. Ris gir et valg uten gluten |
| Frikadeller | poteter | brød | Kilden sier kokte poteter |
| Sprø laks med panko | poteter | ris | Vanlig til ovnsbakt laks |
| Frittata med asparges | 40 g brød til | 85 g poteter | Kilden serverer med brød, og retten har alt 40 g |

**Anbefales, og kan fjernes**

| Rett (grønnsaker i retten) | Standard | Alternativer | Hvorfor |
|---|---|---|---|
| Frikadeller (40 g) | kål | agurk, erter, gulrot | Kilden sier rødkål, som vi mangler tall for. Vanlig kål er nærmest |
| Sprø laks med panko (0 g) | brokkoli | erter, agurk, gulrot | Kan stekes på samme brett |
| Frittata med asparges (35 g) | tomat | salat, agurk | Klassisk til italiensk eggerett, og krever lite arbeid |
| Laks med chilisaus og ris (63 g) | 50 g agurk | 50 g brokkoli, 50 g kål | Kjølig og sprøtt til sterk saus. Retten har alt gulrot og erter |
| Spagetti med laks (22 g) | spinat | brokkoli, erter, salat | Kan vendes rett i den varme sausen |
| Koshary (50 g) | 50 g agurk | 50 g kål, 50 g salat | Friskt til en tung rett som alt har tomatsaus |
| Ris med tofu (0 g) | brokkoli | spinat, gulrot, agurk | Kan stekes i pannen etter tofuen |
| Falafel (29 g) | tomat | agurk, kål, salat | Vanlig i pitabrød med falafel |
| Karrigryte med potet (15 g, lite protein) | erter | spinat, brokkoli | Potet og erter i karri er en klassisk indisk rett. Ertene gir også proteinet retten mangler: fra 9 til 12 % |

**Hele måltidet med standardvalget**

| Rett | kcal | Kroner | Dyrevelferd | Etikk |
|---|---:|---:|---:|---:|
| Italiensk kyllinggryte | 552 (363) | 61 (60) | 71 (58) | 65 (61) |
| Lysing med urter | 437 (301) | 85 (79) | 85 (78) | 78 (73) |
| Rød linsesuppe | 442 (238) | 13 (7) | 100 (100) | 82 (83) |
| Frikadeller | 541 (378) | 36 (29) | 72 (61) | 64 (51) |
| Sprø laks med panko | 671 (509) | 78 (63) | 62 (52) | 64 (51) |
| Frittata med asparges | 439 (325) | 44 (35) | 83 (77) | 72 (67) |
| Laks med chilisaus og ris | 607 (603) | 49 (44) | 71 (70) | 64 (62) |
| Spagetti med laks | 665 (648) | 42 (39) | 70 (69) | 66 (61) |
| Koshary | 444 (439) | 18 (13) | 100 (100) | 83 (82) |
| Ris med tofu | 590 (564) | 35 (26) | 100 (100) | 76 (71) |
| Falafel | 554 (542) | 23 (17) | 100 (100) | 84 (82) |
| Karrigryte med potet | 502 (437) | 17 (12) | 100 (100) | 83 (77) |

Gulrot er standard på ingen av rettene. Brokkoli, tomat og agurk er standard på to hver, kål, spinat og erter på én. Kilden til frittataen foreslår frisk frukt. Det er ikke én
bestemt vare, så det kan ikke regnes med.

Kyllinggryten, frikadellene og koshary er regnet på nytt 02.01.2027, etter bytte av varer (#1148). Eksemplene i del 3 står som 01.01.2027.

Tre av måltidene er [regnet for hånd](../scoring/fasit/hele-maltider/README.md) fra kildetallene: kyllinggryten, frikadellene og karrigryten.

**Det prøven viser**

- **Reglene treffer det som alt er vurdert.** De seks rettene der det mettende mangler eller er for lite, er de samme seks som ikke er hele middager i `completeFor`.
- **Alle 12 havner mellom 400 og 800 kcal** med tilbehøret, også med hvert av alternativene. Lavest er frittata med poteter og agurk, 402 kcal.
- **Grensen for mettende er lite følsom.** Når panering og brødsmuler holdes utenfor, har ingen av rettene mellom 1 og 101 kcal fra slike varer.
- **Grensen for grønnsaker betyr mer.** Med 60 g ville 8 retter trengt grønnsaker, med 100 g ville 10.
- **Protein målt i gram ble forkastet.** Et krav om 15 g ville stoppet fire belgvekstretter. Andelen på 10 % slår bare ut for karrigryten.
- Få av dagens småretter gir en hel grønnsaksporsjon. Derfor trengs enkle grønnsaker uten oppskrift.

**Tre kombinasjoner av to eller flere oppskrifter.** Tidene er ikke kontrollert, så ingen er godkjent.

| Kombinasjon | kcal | Protein | Resultat |
|---|---:|---:|---|
| Rød linsesuppe og to bruschetta | 448 | 19 g | Fyller alle tre delene |
| Falafel, en halv tzatziki og en halv tabbouleh | 687 | 23 g | Fyller alle tre |
| Gulrotsuppe og osteomelett | 544 | 34 g | Mangler mettende, trenger brød |

## 5. Sikkerhet og svakheter

- Grensene 75 g, 90 kcal og 10 % er satt med kjennskap til de samme 20 rettene. De er siden prøvd på ti nye
  middager uten uenighet (del 6).
- Grønnsaker er målt i rå gram, og tomatpuré teller med sin egen vekt. Det gjør tallene litt usikre.
- Forskjeller på noen få poeng i skår er mindre enn usikkerheten og skal ikke fremheves.
- Loff er brukt i utregningen fordi grovt brød ikke finnes som ingrediens hos oss. Anbefalingen er grovt brød.
- Det er enklere å fylle delene enn å lage en god middag. Derfor leser agenten retten og avgjør hva som passer, og en annen kontrollerer.

## 6. Prøving på nye oppskrifter

Grensene regnes ikke som ferdige før de er prøvd på retter de ikke ble laget av.

1. **Prøv på de ti første nye middagene.** Agenten leser oppskriften og noterer selv, før den ser kodens svar: må noe til, hva anbefales, og er den
   en hel middag? Så sammenlignes de to. Kontrolløren gjør det samme uten å ha sett det første svaret.
2. **Noter hver uenighet** med grunn: feil grense, feil gruppe på en ingrediens, eller en rett som er et reelt unntak.
3. **Er agent og kode uenige om samme grense i to eller flere av de ti rettene,** lages et forslag til ny grense med tall for alle middagene. Peder avgjør det. Én uenighet
   løses med en begrunnelse på retten.
4. **Etter ti retter** skrives resultatet her, og grensene foreslås som ferdige eller endret.

**Et forsøk, 01.01.2027.** Dette teller ikke blant de ti, for vurderingen ble ikke gjort før kodens svar var lest. To middagsretter ligger i filene uten å være på nettstedet, og var ikke med da grensene ble laget:

| Rett | Koden sier | Vår vurdering |
|---|---|---|
| Rød linsegryte med gulrot | 237 kcal, mangler noe mettende | Enig. Trenger ris |
| Krydret tomatsuppe | 891 kcal, 3 % protein, mangler noe mettende | Enig i at den ikke er en god middag. Med brød blir den over 800 kcal, så porsjonen må vurderes først |

**Resultat, 02.01.2027.** Ti nye middager fra den store piloten (#696) er prøvd. Agenten og kontrolløren skrev hver sin vurdering før de så kodens svar.

| Rett (porsjoner) | Koden sier at dette mangler | Agenten og kontrolløren |
|---|---|---|
| Kikertgryte med potet og safran (3) | ingenting | Enige |
| Ovnsbakt torsk med kokos (3) | noe mettende, grønnsaker | Enige: ris må til, brokkoli anbefales |
| Brun ris med kalkunkjøttdeig (3) | ingenting | Enige. Tomaten gir 112 g grønnsaker |
| Vegansk chili (8) | ingenting, når brødet kilden foreslår er med | Enige |
| Bønnegryte med paprika og ris (6) | grønnsaker (67 g) | Enige: litt grønnsaker anbefales |
| Dal med løk (3) | noe mettende, grønnsaker | Enige: ris må til, grønnsaker anbefales |
| Linser med brun ris (2) | grønnsaker (33 g) | Enige: grønnsaker anbefales |
| Linsesuppe med bygg og tomat (3) | noe mettende (bygget gir 26 kcal) | Enige: brød må til |
| Sursøt fiskeform (4) | noe mettende | Enige: ris må til |
| Ertesuppe med røkt svinenakke (12) | noe mettende, grønnsaker (13 g) | Enige: brød må til, gulrot anbefales |

- **Ingen uenighet om grensene** på 90 kcal, 10 % protein og 75 g grønnsaker. De foreslås som ferdige, uten endring.
- **Uenigheten gjaldt antall porsjoner,** ikke delene av måltidet. I kikertgryten og chilien bommet hodeoverslaget av energien, og i torsken trakk
  koden fra tilbehør som bare anbefales (#1106, rettet).
- **Begrensning:** De to vurderingene kommer fra samme slags modell og de samme reglene, så enigheten er svakere enn mellom to fagfolk. Ingen av de ti rettene
  manglet protein (lavest var 13 %), så den grensen er minst prøvd.

## 7. Hvem gjør hva

| Oppgave | Hvem | Status |
|---|---|---|
| Datafelt for «må til», «anbefales», standard og alternativer | Dev | Ferdig ([#1051](https://github.com/peohol/etisk-mat/pull/1051)) |
| Tilbehøret i kalender, handleliste, rangering og «Mest for pengene» | Dev | Gjenstår |
| Ikke si at noe mettende mangler når retten er vurdert som en hel middag uten | Dev | Gjenstår |
| Nye tilbehør som kan regnes med (under) | Dev legger dem inn | Ferdig ([#1053](https://github.com/peohol/etisk-mat/pull/1053)) |
| Legge tilbehøret i del 4 inn på rettene | Kunnskap | Ferdig |
| Mulighet for å opprette en ingrediens som bare brukes som tilbehør, så grovt brød og rødkål kan få tall | Dev | Gjenstår. Nye ingredienser kommer i dag bare fra oppskrifter |
| Prøve grensene på nye oppskrifter | Kunnskap | Ferdig 02.01.2027, 10 av 10 (del 6) |
| Mengde eller andel i skårene, [#1050](https://github.com/peohol/etisk-mat/issues/1050) | Kunnskap | Senere |

**De nye tilbehørene.** Ris, poteter, brød, revet gulrot og revet kål fantes fra før. Grønnsaker veies rå, og matvaren er den ingrediensen selv bruker.

| Tilbehør | Spist mengde | Matvare i Matvaretabellen | Regnes av | Del |
|---|---:|---|---|---|
| pasta | 195 g | 05.130 | 75 g `ing-pasta` | mettende |
| pitabrød | 75 g | 05.188 | 75 g `ing-mvt-pitabrod` | mettende |
| brokkoli | 100 g | 06.748 | 100 g `ing-mvt-brokkoli` | grønnsaker |
| erter | 100 g | 06.027 | 100 g `ing-frosne-erter` | grønnsaker |
| spinat | 100 g | 06.064 | 100 g `ing-spinat` | grønnsaker |
| agurk | 100 g | 06.010 | 100 g `ing-mvt-agurk` | grønnsaker |
| tomat | 100 g | 06.754 | 100 g `ing-mvt-tomat` | grønnsaker |
| salat | 100 g | 06.058 | 100 g `ing-salat` | grønnsaker |
