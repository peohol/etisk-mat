# Revisjon av porsjonene i de publiserte oppskriftene

Laget av Etisk mat Kunnskap 31.12.2026. Alle 38 rettene på nettstedet er lest mot kildeteksten som er lagret i `data/pipeline/work/`
(fire av sidene er hentet på nytt, og var uendret). Begrunnelsene for hver rett, og rettelsene i maskinlesbar form, står i
[`vurdering.json`](vurdering.json). Referansene og beslutningsreglene står i [`faggrunnlag.md`](faggrunnlag.md). Ingen data er endret.

## Hovedfunn

1. **Porsjonstallene er stort sett riktig gjengitt fra kildene.** Ingen porsjonstall er feil avskrift. De store
   forskjellene kommer av at kildene mener ulike ting med «porsjon», og av at noen retter mangler tilbehør.
2. **10 av 38 retter bør få et annet standardtall, 7 av dem hovedretter.** De tydeligste er spagetti med laks (2 → 4), ris med tofu
   (1 → 2), ris med svarte bønner (4 → 2) og koshary (7 → 5).
3. **12 retter har minst én mengde som bør rettes**, i alt 12 linjer. Bare få betyr noe for porsjonen: poteten i fiskegryten,
   risen i tofuretten og agurken i tzatzikien. Rettelsene løser ikke forskjellene i energi.
4. **Lav energi betyr oftest manglende tilbehør eller mye vann, ikke for liten porsjon.** Det gjelder rød linsesuppe, kylling i
   folie, lysing, frikadeller, frittata og kyllinggryte. De bør beholde porsjonstallet og merkes som retter som trenger tilbehør.
5. **Ris til servering behandles ulikt.** Den er regnet med i auberginepanne, karrigryte og kikertgryte (ca. 190 kcal per person), men ikke
   i kylling i folie, selv om kilden foreslår ris i alle fire. Det påvirker pris, næring og skårer.

## Dette må simuleringen og modellen ta hensyn til

- **Noe tilbehør er regnet per person.** I åtte retter er ris, brød, pita eller salat lagt inn som én porsjon per person, og appen lar mengden
  følge antall personer. Energien per person endres derfor mindre enn antallet tilsier. Auberginepannen går bare fra ca. 350 til 400 kcal når den
  deles på tre i stedet for fire. Av disse får ingen nytt antall i modell E.
- **Antall ting er ikke antall personer.** Arme riddere (skiver), bananbrød (skiver), bruschetta (skiver) og pannekaker (stykker) bør ha antall
  enheter som en egen opplysning. For arme riddere er kildens «porsjon» én skive.
- **Skår per 100 g eller per ingrediens** endres ikke av nytt porsjonstall, men rettelsene i mengder kan endre dem.

## Hovedretter

A = datafeil, B = lite egnet porsjon i kilden, C = trenger eller forutsetter tilbehør, D = kategori, E = rimelig variasjon, F = for svakt grunnlag.
«Kilde» betyr at kilden oppgir tallet, «anslag» at vi har satt det. Ferdig vekt er et grovt anslag. **Fet** skrift er endret antall.

| Rett | Porsjoner nå (grunnlag) | kcal nå | kcal rettet | Funn | Forslag (modell E) | kcal | Ferdig vekt | Usikkerhet |
|---|---|---:|---:|---|---:|---:|---:|---|
| Spagetti med laks, fløtesaus og dill | 2 (kilde) | 1309 | 1296 | A, B, F | **4** | 648 | ca. 280 g | lav |
| Ris med tofu, mandler og cashewnøtter | 1 (kilde) | 1216 | 1130 | A, B, F | **2** | 565 | ca. 260 g | lav |
| Lasagne | 4 (kilde) | 891 | – | B, E | **5** | 713 | ca. 440 g | lav |
| Ris med svarte bønner, tomat og chili | 4 (kilde) | 157 | – | B, D, E | **2** | 314 | ca. 410 g | lav |
| Rød linsesuppe | 4 (kilde) | 238 | – | C, E | 4 | 238 | ca. 450 g | lav |
| Kylling i folie med appelsin, spinat og cherrytomater | 4 (kilde) | 284 | – | C, E, F | 4 | 284 | ca. 360 g | lav |
| Amerikanske pannekaker | 3 (kilde) | 222 | – | B, C, E | **2** | 333 | ca. 190 g | lav |
| Arme riddere | 3 (intervall) | 167 | – | B, C | **2** | 250 | ca. 110 g | lav |
| Auberginepanne med kikerter og brokkoli | 4 (kilde) | 347 | – | C, E | 4 | 347 | ca. 480 g | lav |
| Kikertgryte med squash og peanøttsmør | 6 (kilde) | 393 | – | C, E | 6 | 393 | ca. 480 g | lav |
| Koshary med ris, linser, makaroni og tomatsaus | 7 (kilde) | 309 | 314 | A, B | **5** | 439 | ca. 360 g | middels |
| Osteomelett | 2 (anslag) | 421 | – | E, F | 2 | 421 | ca. 140 g | middels |
| Fiskegryte med potet, paprika og tomat | 4 (anslag) | 475 | 583 | A, E | 4 | 583 | ca. 530 g | lav |
| Karrigryte med potet og kikerter | 5 (kilde) | 442 | 437 | A, C, F | 5 | 437 | ca. 300 g | middels |
| Falafel | 6 (anslag) | 587 | 542 | A, C, F | 6 | 542 | ca. 240 g | middels |
| Ovnsbakt lysing med urter og pinjekjerner | 2 (kilde) | 301 | – | C, F | 2 | 301 | ca. 230 g | middels |
| Italiensk kyllinggryte med tomat og sopp | 4 (kilde) | 368 | – | B, C, F | 4 | 368 | ca. 480 g | middels |
| Frikadeller av kalv og svin | 4 (anslag) | 378 | – | C, E | 4 | 378 | ca. 160 g | lav |
| Frittata med asparges | 4 (kilde) | 325 | – | C, E | 4 | 325 | ca. 180 g | lav |
| Sprø ovnsbakt laks med panko | 4 (anslag) | 509 | – | C, E | 4 | 509 | ca. 170 g | lav |
| Ovnsbakt laks med chilisaus, ris og grønnsaker | 3 (kilde) | 604 | 603 | A, E | 3 | 603 | ca. 440 g | lav |
| Pasta med spinat og pekannøtter | 5 (anslag) | 637 | – | E, F | 5 | 637 | ca. 400 g | lav |
| Pasta med svarte bønner, mais og tacokrydder | 4 (kilde) | 517 | – | E | 4 | 517 | ca. 520 g | lav |

## Andre retter

| Rett | Porsjoner nå (grunnlag) | kcal nå | kcal rettet | Funn | Forslag (modell E) | kcal | Ferdig vekt | Usikkerhet |
|---|---|---:|---:|---|---:|---:|---:|---|
| Gresk salat med vannmelon og feta | 2 (anslag) | 634 | – | D, F | **4** | 317 | ca. 150 g | middels |
| Gazpacho | 4 (anslag) | 250 | – | E | 4 | 250 | ca. 410 g | lav |
| Grønnsaksuppe | 7 (intervall) | 46 | – | E, F | 7 | 46 | ca. 280 g | middels |
| Gulrotsuppe | 6 (anslag) | 126 | 122 | A, E | 6 | 122 | ca. 330 g | middels |
| Bruschetta | 8 (anslag) | 105 | – | C, F | 8 | 105 | ca. 35 g | middels |
| Caprese-salat | 2 (intervall) | 126 | – | E, F | 2 | 126 | ca. 85 g | lav |
| Guacamole | 6 (anslag) | 254 | – | E, F | **8** | 190 | ca. 100 g | middels |
| Salsa | 10 (anslag) | 14 | – | E | 10 | 14 | ca. 60 g | lav |
| Pico de gallo | 6 (anslag) | 11 | 13 | A, E | 6 | 13 | ca. 75 g | lav |
| Potetmos | 4 (kilde) | 318 | 282 | A, E | 4 | 282 | ca. 230 g | lav |
| Søtpotetfries med lønnesirup | 4 (anslag) | 381 | – | E, F | 4 | 381 | ca. 180 g | middels |
| Tabbouleh | 8 (kilde) | 201 | – | E | 8 | 201 | ca. 150 g | lav |
| Timatim fitfit (etiopisk tomatsalat) | 4 (kilde) | 91 | 84 | A, E | 4 | 84 | ca. 130 g | lav |
| Tzatziki | 4 (anslag) | 142 | 134 | A, F | **6** | 90 | ca. 100 g | middels |
| Bananbrød | 12 (anslag) | 251 | – | E | 12 | 251 | ca. 85 g | lav |

## Foreslåtte rettelser av mengder

**6 av rettelsene krever Peders ja til å bruke USDA for vekt.** Det gjelder: Spagetti med laks, fløtesaus og dill; Fiskegryte med potet, paprika og tomat; Karrigryte med potet og kikerter; Pico de gallo; Timatim fitfit (etiopisk tomatsalat); Tzatziki. USDA er bare godkjent for næring. Se beslutning 5 i
[utredningen](README.md#12-beslutninger-for-peder). De andre 6 bygger på kildens egne mål, Matvaretabellen og FAO/INFOODS. Tre av dem bruker Matvaretabellens
spiselige andel: gulrot i laksen med chilisaus og i gulrotsuppen, og poteten i potetmosen.

| Rett | Ingrediens | Nå | Forslag | Grunnlag | Sikkerhet | Krever ja til USDA |
|---|---|---:|---:|---|---|---|
| Spagetti med laks, fløtesaus og dill | liten løk | 160 g | 70 g | USDA FoodData Central, SR Legacy: liten løk 70 g | middels | **ja** |
| Ris med tofu, mandler og cashewnøtter | ris | 120 g | 95 g | Kildens eget volummål (½ kopp = 1,2 dl) og Matvaretabellen 05.305: 80 g per dl tørr basmatiris | middels | nei |
| Koshary med ris, linser, makaroni og tomatsaus | pasta | 82,9 g | 92 g | FAO/INFOODS Density Database 2.0: kort makaroni, rå, 0,39 g/ml. Matvaretabellen går normalt foran, men har bare «Pasta, naturell» (35 g per dl) og dekker ikke denne formen (ADR 0083) | middels | nei |
| Fiskegryte med potet, paprika og tomat | potet | 200 g | 738 g | USDA FoodData Central, SR Legacy: stor potet med skall 369 g | middels | **ja** |
| Karrigryte med potet og kikerter | liten løk | 160 g | 70 g | USDA FoodData Central, SR Legacy: liten løk 70 g | middels | **ja** |
| Falafel | tørkede kikerter | 480 g | 379 g | Kildens eget volummål (2 kopper = 4,7 dl) og Matvaretabellen 06.091: 80 g per dl tørre kikerter | middels | nei |
| Ovnsbakt laks med chilisaus, ris og grønnsaker | gulrot | 100 g | 89 g | Matvaretabellen: 89 % av gulroten er spiselig. Kilden sier «Peel the carrots» | middels | nei |
| Gulrotsuppe | gulrot | 800 g | 712 g | Matvaretabellen: 89 % av gulroten er spiselig. Oppskriften sier at den skal skrelles | middels | nei |
| Pico de gallo | hakket tomat | 260,2 g | 360 g | USDA FoodData Central, SR Legacy: 180 g per kopp hakket tomat | middels | **ja** |
| Potetmos | potet | 1000 g | 820 g | Matvaretabellen: 82 % av poteten er spiselig. Kilden sier «Peel the potatoes» | middels | nei |
| Timatim fitfit (etiopisk tomatsalat) | liten løk | 160 g | 70 g | USDA FoodData Central, SR Legacy: liten løk 70 g | middels | **ja** |
| Tzatziki | små agurker | 650 g | 316 g | USDA FoodData Central, SR Legacy: liten agurk 158 g | middels | **ja** |

I tofuretten og falafelen har vi skrevet av kilden riktig, men kilden motsier seg selv (½ kopp ris kan ikke veie 120 g). Der velger vi volumet. For poteten
i fiskegryten er 100 g klart for lite for en stor bakepotet. Matvaretabellen har ingen vekt for bakepotet, så USDAs 369 g er foreslått.

Makaronien i koshary er 92 g med FAO/INFOODS og 122 g med USDA. Osten i omeletten er 10 g per skive hos oss, 20 g for ferdigskivet cheddar i Matvaretabellen
og 28 g hos USDA. Kilden oppgir ikke skivetykkelsen, så den rettes ikke.

### Metodefunn: stykkvekter for amerikanske kilder

Norske stykkvekter brukes på amerikanske oppskrifter. Matvaretabellens middels potet er 55 g, USDAs er 213 g. Når kilden oppgir størrelsen, er det en feil
som kan rettes, og rettelsen står i tabellen over. Når kilden bare sier «3 potatoes», er det et valg av standardvekt, og da foreslår vi ingen retting nå. Det gjelder
poteten i karrigryten (165 g mot 639 g) og potet og nepe i grønnsaksuppen (55 g mot 213 g, 40 g mot 122 g). Porsjonstallene blir de samme uansett. Valget bør
gjøres én gang for alle oppskrifter, fordi det også rammer nye. Matvaretabellen har dessuten bare én vekt for løk og agurk, så «small» får vekten til en vanlig.

## Kontrollert og funnet i orden

- **Hermetikk (#910):** bønner, kikerter og mais er regnet uten væske.
- **Ris med svarte bønner:** 2 kopper kokt ris er regnet som kokt (ca. 316 g), som svarer til 112 g tørr ris.
- **Panering:** mel og panko på laksen og strøet på lysingen er regnet som det som fester seg.
- **Næringskoblinger:** energien per 100 g er sjekket for alle ingredienser over 20 g. Ingen er koblet til en åpenbart feil matvare eller
  forveksler tørr og kokt vare.
- **Laks med chilisaus** er en god referanse. Kilden oppgir 450 g ferdig mat og 26 g protein per porsjon. Vi får ca. 440 g og 25 g.

## Kan ikke avgjøres fra kildene

- Lysing: om 200 g er for én eller to fileter.
- Olje i falafel, ris med tofu og gresk salat: hvor mye som blir igjen i pannen eller bollen.
- Spagetti med laks: om «cream» er kremfløte eller matfløte.
- Pakker, bunter og brød uten oppgitt størrelse.
- Osteomelett: hvor tykke osteskivene er.
- Poteter og neper uten oppgitt størrelse, se metodefunnet.
- Antall porsjoner av guacamole og tzatziki. Kildene oppgir ikke noe, så 8 og 6 er våre anslag. For tzatzikien: Uten USDA-vekten regnes agurken som 650 g. Da passer 8 porsjoner bedre enn 6.
- Lasagne: Peder har selv oppgitt 4. Det bevares som kildens tall, også om standardporsjonen blir 5.
