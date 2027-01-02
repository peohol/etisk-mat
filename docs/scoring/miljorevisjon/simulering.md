# Simulering av miljøskåren

Laget av `pnpm miljo:utred simuler`, ikke rediger for hånd. Grunnlag: 66 retter og 28 måltider frosset 2027-01-02 (commit `96ed1bd`), og 41 referanseretter. Planen og kravene står i [plan.md](plan.md), tolkningen i [README.md](README.md).

Kontroll: modellen gir appens egen miljøskår for alle rettene og måltidene. Største avvik er 0,0001 poeng.

**Dagens omregning** er appens kurver. **Ny omregning** er 100 / (1 + belastning mot verdens gjennomsnittlige kosthold), så 50 poeng er «som gjennomsnittet». A er kg råvarer, B kg ferdig mat, C energi, D porsjon, E helt måltid, F1 vekt og energi, F2 næringsindeks. I A–F2 er mengden satt slik at medianen av hovedrettene er lik, for å kunne sammenligne. **Forslaget** er Kunnskaps: mengden måles mot en dags mat i verden, og oppskriftene våre påvirker ikke målestokken.

## Kravene

Tallene er endring i poeng for alle rettene. Krav 1–4 skal være 0. Krav 5 gjelder supper og gryter og skal være høyst 2. Krav 7 skal være over 0. Snudde par er retter med minst 30 % lavere belastning både per kg og per kcal som likevel får dårligst skår.

| Metode | 1 Mer vann | 2 Koker inn | 3 Dobbel | 4 Flere porsjoner | 5 Kraft for vann | 7 Halvert ost | 8 Snudde par | 9–10 Brutt rekkefølge | 11 Verste utslag av 10 % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A, dagens omregning | 0,0 | 0,0 | 0,0 | 0,0 | −0,3 til +10,6 | +2,0 til +4,2 | 9 av 2547 | ingen | −1,2 (Kjøttkaker med poteter og erter) |
| B, dagens omregning | +2,1 til +26,8 | −7,0 til −1,6 | 0,0 | 0,0 | −7,1 til +4,6 | +7,2 til +8,9 | 91 av 2547 | ingen | +2,1 (Ris med tofu, mandler og cashewnøtter) |
| C, dagens omregning | 0,0 | 0,0 | 0,0 | 0,0 | −15,9 til −1,2 | +0,5 til +2,2 | 105 av 2547 | Grønn salat bak To brødskiver med gulost; Dampet brokkoli bak To brødskiver med gulost | +2,2 (Grønn salat) |
| D, dagens omregning | 0,0 | 0,0 | 0,0 | +1,8 til +19,4 | −7,5 til −2,4 | +6,3 til +8,4 | 206 av 2547 | ingen | −2,4 (Italiensk kyllinggryte med tomat og sopp) |
| E, dagens omregning | 0,0 | 0,0 | 0,0 | +1,3 til +17,3 | −6,0 til −1,9 | +5,8 til +7,8 | 229 av 2533 | ingen | −2,4 (Biff med poteter og salat) |
| F1, dagens omregning | 0,0 | 0,0 | 0,0 | 0,0 | −2,3 til +3,1 | +0,8 til +3,1 | 6 av 2547 | ingen | −1,0 (Kjøttkaker med poteter og erter) |
| F2, dagens omregning | 0,0 til +0,2 | 0,0 | 0,0 | 0,0 til +5,7 | −15,9 til −1,3 | +2,2 til +3,7 | 336 av 2547 | ingen | −1,4 (Krydret tomatsuppe) |
| A, ny omregning | 0,0 | 0,0 | 0,0 | 0,0 | −0,7 til +11,7 | +1,4 til +3,9 | 8 av 2547 | ingen | −1,3 (Lapskaus med svin) |
| B, ny omregning | +2,0 til +28,7 | −7,5 til −1,5 | 0,0 | 0,0 | −7,6 til +5,9 | +6,8 til +7,3 | 84 av 2547 | ingen | +2,4 (Ris med tofu, mandler og cashewnøtter) |
| C, ny omregning | 0,0 | 0,0 | 0,0 | 0,0 | −29,2 til −1,5 | +0,2 til +2,2 | 108 av 2547 | Grønn salat bak To brødskiver med gulost; Dampet brokkoli bak To brødskiver med gulost | +2,3 (Grønn salat) |
| D, ny omregning | 0,0 | 0,0 | 0,0 | +1,6 til +19,9 | −8,0 til −2,4 | +7,2 til +7,7 | 201 av 2547 | ingen | −2,3 (Havregrøt med melk) |
| E, ny omregning | 0,0 | 0,0 | 0,0 | +1,2 til +18,4 | −6,1 til −1,9 | +7,1 til +8,0 | 217 av 2533 | ingen | −2,0 (Krydret tomatsuppe) |
| F1, ny omregning | 0,0 | 0,0 | 0,0 | 0,0 | −3,0 til +3,2 | +0,6 til +3,0 | 4 av 2547 | ingen | −1,1 (Lapskaus med svin) |
| F2, ny omregning | 0,0 til +0,1 | 0,0 | 0,0 | 0,0 til +6,3 | −18,3 til −1,4 | +2,1 til +4,4 | 311 av 2547 | ingen | −1,5 (Krydret tomatsuppe) |
| Forslaget, 75 % vekt | 0,0 | 0,0 | 0,0 | 0,0 | −1,2 til +7,9 | +1,2 til +3,6 | 5 av 2547 | ingen | −1,2 (Lapskaus med svin) |
| Forslaget (halvt vekt, halvt energi) | 0,0 | 0,0 | 0,0 | 0,0 | −2,2 til +5,4 | +1,0 til +3,2 | 3 av 2547 | ingen | −1,1 (Lapskaus med svin) |
| Forslaget, 25 % vekt | 0,0 | 0,0 | 0,0 | 0,0 | −4,5 til +3,1 | +0,8 til +2,9 | 8 av 2547 | ingen | −1,0 (Lapskaus med svin) |

## Hva tillegg gjør med hovedretter

Median endring, spennet, og antall av 72 hovedretter som får mer enn 5 poeng.

| Metode | 30 g mer rapsolje til fire | 50 g mer sukker til fire | 20 g rapsolje mer per person | 50 g sukker mer per person | 200 g potet mer per person | 25 g gulost mer per person | 25 g storfekjøttdeig mer per person |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A, dagens omregning | −0,1 (−7,4 til +0,8; 0) | +0,5 (+0,1 til +2,8; 0) | −0,1 (−7,6 til +2,0; 0) | +1,6 (+0,3 til +5,5; 1) | +7,5 (+1,5 til +16,6; 57) | −8,3 (−29,3 til −0,8; 0) | −9,6 (−31,4 til −1,6; 0) |
| A, ny omregning | −0,1 (−9,5 til +0,7; 0) | +0,5 (+0,1 til +2,8; 0) | −0,3 (−9,8 til +1,8; 0) | +1,7 (+0,4 til +5,6; 1) | +8,8 (+2,1 til +17,7; 62) | −9,6 (−29,3 til −0,6; 0) | −11,1 (−31,1 til −1,2; 0) |
| B, ny omregning | −0,2 (−10,0 til +0,8; 0) | +0,3 (−0,4 til +3,6; 0) | −0,4 (−9,7 til +2,0; 0) | +1,2 (−1,3 til +7,2; 2) | +6,8 (+0,1 til +19,2; 50) | −9,7 (−29,3 til −0,2; 0) | −11,6 (−31,5 til −1,1; 0) |
| C, ny omregning | +2,8 (−5,6 til +10,5; 7) | +2,1 (+0,6 til +8,9; 4) | +6,5 (−0,9 til +20,1; 51) | +7,1 (+2,2 til +22,1; 56) | +3,4 (−1,5 til +14,8; 14) | −6,4 (−26,0 til +3,3; 0) | −9,7 (−30,6 til −0,7; 0) |
| D, ny omregning | −0,9 (−9,2 til −0,2; 0) | −0,6 (−1,3 til +1,3; 0) | −2,2 (−10,9 til −0,5; 0) | −2,4 (−4,7 til +1,1; 0) | −5,2 (−8,0 til −3,4; 0) | −12,1 (−30,9 til −2,3; 0) | −14,1 (−32,4 til −2,6; 0) |
| E, ny omregning | −0,8 (−1,3 til −0,2; 0) | −0,5 (−1,0 til −0,3; 0) | −2,0 (−3,4 til −0,5; 0) | −1,9 (−3,5 til −1,2; 0) | −4,3 (−6,3 til −2,5; 0) | −11,4 (−19,5 til −2,3; 0) | −12,6 (−21,8 til −2,5; 0) |
| F1, ny omregning | +1,3 (−7,6 til +3,6; 0) | +1,2 (+0,7 til +3,9; 0) | +3,1 (−5,2 til +8,1; 9) | +4,3 (+2,5 til +9,8; 23) | +5,9 (+1,8 til +13,5; 51) | −7,8 (−27,7 til −0,2; 0) | −11,0 (−30,9 til −1,0; 0) |
| F2, ny omregning | +0,6 (−7,7 til +2,1; 0) | −0,6 (−1,7 til +1,2; 0) | +1,5 (−7,6 til +5,0; 1) | −2,3 (−6,5 til +1,0; 0) | +3,2 (−0,3 til +9,1; 19) | −5,1 (−26,6 til +1,9; 0) | −9,3 (−29,0 til −0,1; 0) |
| Forslaget, 75 % vekt | +0,4 (−5,2 til +1,5; 0) | +0,7 (+0,2 til +3,1; 0) | +1,1 (−4,0 til +3,7; 0) | +2,4 (+0,9 til +6,4; 3) | +7,6 (+2,4 til +16,4; 61) | −9,2 (−28,0 til −0,5; 0) | −11,5 (−30,7 til −1,1; 0) |
| Forslaget (halvt vekt, halvt energi) | +0,9 (−2,2 til +2,7; 0) | +0,8 (+0,4 til +3,3; 0) | +2,3 (−1,0 til +6,1; 2) | +2,9 (+1,6 til +7,2; 4) | +6,5 (+2,6 til +15,0; 58) | −8,5 (−26,6 til −0,4; 0) | −11,1 (−30,0 til −1,0; 0) |
| Forslaget, 25 % vekt | +1,4 (+0,4 til +3,8; 0) | +1,0 (+0,6 til +3,6; 0) | +3,4 (+1,3 til +8,4; 14) | +3,5 (+2,0 til +8,1; 11) | +5,7 (+2,3 til +13,4; 45) | −7,6 (−24,8 til −0,1; 0) | −10,6 (−29,1 til −0,9; 0) |

### Hermetiske belgvekster i stedet for tørre

Samme linser eller bønner og samme belastning, men 2,5 ganger så høy vekt. Endringen burde vært 0.

| Metode | Median | Spenn | Over 5 poeng, av 13 |
| --- | --- | --- | --- |
| A, dagens omregning | +5,9 | +1,1 til +11,2 | 10 |
| A, ny omregning | +7,6 | +1,3 til +13,8 | 11 |
| Forslaget, 75 % vekt | +5,8 | +1,2 til +10,1 | 9 |
| Forslaget, 50 % vekt | +3,8 | +1,0 til +6,7 | 2 |
| Forslaget, 25 % vekt | +1,9 | +0,6 til +4,0 | 0 |
| Forslaget, 0 % vekt | 0,0 | 0,0 til +2,4 | 0 |

## Menyer over tid

2 000 tilfeldige uker med sju av 72 middager. Hver kveld har lik energi i alle kolonnene unntatt den tredje. Tallet er rangkorrelasjonen mellom snittet av skårene og ukens samlede belastning per person (1 = skårene rangerer ukene helt riktig). Lik næring er de 288 ukene innen 10 % av medianen for protein og fiber. Metoder med energi i nevneren (C, F1, forslaget) har en fordel når energien er lik, se neste tabell. Siste kolonne er hvor mye lavere belastning enn snittet tidelen av ukene med best skår har. Det beste mulige er 35 %.

| Metode | Lik energi | Også lik næring | Porsjonene som de står | Spart med de beste ukene |
| --- | --- | --- | --- | --- |
| A, dagens omregning | 0,78 | 0,73 | 0,78 | 28 % |
| B, dagens omregning | 0,79 | 0,77 | 0,77 | 29 % |
| C, dagens omregning | 0,90 | 0,86 | 0,75 | 33 % |
| D, dagens omregning | 0,81 | 0,77 | 0,91 | 28 % |
| E, dagens omregning | 0,83 | 0,79 | 0,92 | 29 % |
| F1, dagens omregning | 0,91 | 0,88 | 0,85 | 32 % |
| F2, dagens omregning | 0,78 | 0,78 | 0,76 | 28 % |
| A, ny omregning | 0,78 | 0,71 | 0,77 | 28 % |
| B, ny omregning | 0,78 | 0,75 | 0,77 | 29 % |
| C, ny omregning | 0,88 | 0,83 | 0,73 | 32 % |
| D, ny omregning | 0,78 | 0,73 | 0,87 | 28 % |
| E, ny omregning | 0,81 | 0,77 | 0,90 | 29 % |
| F1, ny omregning | 0,90 | 0,85 | 0,83 | 32 % |
| F2, ny omregning | 0,77 | 0,76 | 0,74 | 28 % |
| Forslaget, 75 % vekt | 0,83 | 0,77 | 0,80 | 30 % |
| Forslaget (halvt vekt, halvt energi) | 0,88 | 0,82 | 0,82 | 32 % |
| Forslaget, 25 % vekt | 0,91 | 0,86 | 0,83 | 32 % |

### Hva som er likt hver kveld

Resultatet avhenger av om folk spiser like mye energi, like stor porsjon eller like mye vekt. Hver rute viser rangkorrelasjon / spart belastning med de beste ukene. Rettede data er vann bare fra Poore & Nemecek, kraft som vann og riktige tall for hermetiske belgvekster.

| Metode | Lik energi | Porsjonene som de står | Halvt energi, halvt vekt | Lik vekt |
| --- | --- | --- | --- | --- |
| Kilo, ny omregning, dagens data | 0,78 / 28 % | 0,77 / 35 % | 0,89 / 34 % | 0,91 / 38 % |
| Mengde mat, dagens data | 0,88 / 32 % | 0,82 / 37 % | 0,92 / 35 % | 0,87 / 37 % |
| Best mulig, dagens data | 1,00 / 35 % | 1,00 / 43 % | 1,00 / 36 % | 1,00 / 39 % |
| Kilo, ny omregning, rettede data | 0,79 / 28 % | 0,78 / 36 % | 0,89 / 34 % | 0,91 / 37 % |
| Mengde mat, rettede data | 0,88 / 32 % | 0,83 / 38 % | 0,92 / 35 % | 0,87 / 36 % |
| Best mulig, rettede data | 1,00 / 35 % | 1,00 / 43 % | 1,00 / 36 % | 1,00 / 39 % |

## Kravene for kilo og mengde mat

Antall brudd på grensen i planen, og det høyeste utslaget. Krav 1–4 holder for begge. Supper og gryter for kraft, hovedretter for tilleggene.

| Krav | Grense | Kilo, ny omregning, dagens data | Mengde mat, dagens data | Kilo, ny omregning, rettede data | Mengde mat, rettede data |
| --- | --- | --- | --- | --- | --- |
| 5 Kraft i stedet for vann, supper og gryter | 2 | 21 av 25 (+11,7) | 11 av 25 (+5,4) | 0 av 25 (0,0) | 0 av 25 (0,0) |
| 6 30 g olje mer til fire | 2 | 0 av 72 (+0,7) | 2 av 72 (+2,7) | 0 av 72 (+0,7) | 3 av 72 (+2,7) |
| 6 50 g sukker mer til fire | 2 | 1 av 72 (+2,8) | 2 av 72 (+3,3) | 1 av 72 (+2,9) | 1 av 72 (+3,3) |
| 8 Snudde par | 0 | 8 av 2547 | 3 av 2547 | 6 av 2581 | 7 av 2581 |
| 9–10 Brutt rekkefølge | 0 | 0 | 0 | 0 | 0 |
| 11 Verste utslag av 10 % mer av én vare | 3 | 1,3 | 1,1 | 1,3 | 1,1 |
| 20 g olje mer per person | 5 | 0 av 72 (+1,8) | 2 av 72 (+6,1) | 0 av 72 (+1,8) | 2 av 72 (+6,2) |
| 50 g sukker mer per person | 5 | 1 av 72 (+5,6) | 4 av 72 (+7,2) | 1 av 72 (+5,7) | 2 av 72 (+7,2) |
| 200 g potet mer per person | 5 | 62 av 72 (+17,7) | 58 av 72 (+15,0) | 62 av 72 (+17,7) | 60 av 72 (+15,2) |
| Hermetiske i stedet for tørre belgvekster | 5 | 11 av 13 (+13,8) | 2 av 13 (+6,7) | 11 av 13 (+13,8) | 2 av 13 (+6,9) |

## Fordeling og rekkefølge

Rettene i databasen. De tre siste kolonnene er rangkorrelasjoner. En metode som følger energitetthet, løfter tørr og fet mat. En som følger tilsatt vann, løfter suppe.

| Metode | P10 | P25 | Median | P75 | P90 | Lavest–høyest | Samme rekkefølge som i dag | Følger energitetthet | Følger tilsatt vann |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A, dagens omregning | 40 | 54 | 64 | 70 | 78 | 29–83 | 1,00 | −0,56 | 0,16 |
| B, dagens omregning | 41 | 56 | 65 | 75 | 79 | 26–92 | 0,89 | −0,38 | 0,52 |
| C, dagens omregning | 37 | 49 | 59 | 67 | 73 | 26–83 | 0,41 | 0,45 | 0,32 |
| D, dagens omregning | 39 | 52 | 63 | 78 | 82 | 27–93 | 0,72 | −0,17 | 0,21 |
| E, dagens omregning | 47 | 58 | 69 | 81 | 86 | 35–94 | 0,72 | −0,18 | 0,26 |
| F1, dagens omregning | 46 | 55 | 63 | 68 | 74 | 33–82 | 0,89 | −0,17 | 0,30 |
| F2, dagens omregning | 42 | 51 | 62 | 69 | 71 | 29–78 | 0,65 | −0,11 | 0,29 |
| A, ny omregning | 36 | 49 | 61 | 69 | 78 | 27–84 | 1,00 | −0,57 | 0,13 |
| B, ny omregning | 37 | 52 | 63 | 74 | 79 | 24–93 | 0,89 | −0,37 | 0,52 |
| C, ny omregning | 33 | 46 | 55 | 65 | 72 | 4–83 | 0,43 | 0,44 | 0,32 |
| D, ny omregning | 34 | 47 | 61 | 78 | 83 | 25–93 | 0,72 | −0,17 | 0,21 |
| E, ny omregning | 42 | 54 | 68 | 81 | 88 | 32–95 | 0,73 | −0,18 | 0,25 |
| F1, ny omregning | 42 | 51 | 62 | 66 | 74 | 30–82 | 0,90 | −0,19 | 0,29 |
| F2, ny omregning | 37 | 47 | 59 | 68 | 70 | 27–78 | 0,67 | −0,13 | 0,30 |
| Forslaget, 75 % vekt | 38 | 50 | 61 | 68 | 75 | 29–82 | 0,99 | −0,46 | 0,19 |
| Forslaget (halvt vekt, halvt energi) | 40 | 51 | 61 | 67 | 73 | 29–81 | 0,95 | −0,31 | 0,25 |
| Forslaget, 25 % vekt | 41 | 49 | 60 | 66 | 72 | 29–82 | 0,84 | −0,09 | 0,33 |

## Typer retter

Snittet av miljøskåren i hver gruppe av referanseretter.

| Gruppe | A, dagens omregning | A, ny omregning | B, ny omregning | C, ny omregning | D, ny omregning | E, ny omregning | F1, ny omregning | F2, ny omregning | Forslaget, 75 % vekt | Forslaget (halvt vekt, halvt energi) | Forslaget, 25 % vekt |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| suppe og gryte | 67 | 64 | 73 | 48 | 60 | 67 | 59 | 59 | 62 | 60 | 57 |
| salat og grønnsak | 76 | 76 | 75 | 36 | 82 | 85 | 67 | 68 | 73 | 70 | 64 |
| brød, ris, pasta, potet | 68 | 67 | 74 | 69 | 81 | 85 | 69 | 50 | 68 | 69 | 70 |
| belgvekst og plantebasert | 65 | 62 | 66 | 61 | 63 | 70 | 62 | 60 | 63 | 63 | 62 |
| egg, ost og meieri | 50 | 45 | 45 | 48 | 57 | 64 | 47 | 54 | 46 | 47 | 47 |
| fisk | 65 | 62 | 60 | 53 | 49 | 57 | 58 | 62 | 60 | 59 | 57 |
| fjørfe og svin | 53 | 49 | 49 | 42 | 41 | 49 | 46 | 38 | 47 | 46 | 45 |
| drøvtyggere | 39 | 35 | 35 | 33 | 25 | 32 | 34 | 32 | 35 | 34 | 34 |
| olje, nøtter og energitett | 60 | 57 | 61 | 78 | 81 | 84 | 71 | 66 | 64 | 68 | 71 |
| sukker, dessert og bakst | 62 | 60 | 58 | 63 | 73 | 78 | 64 | 45 | 61 | 62 | 62 |

## Retter som endres mest

Fra appen i dag til forslaget med rettede data. Ti opp og ti ned.

| Rett | A | Forslaget | Endring |
| --- | --- | --- | --- |
| Majones som tilbehør | 67 | 76 | +9,6 |
| Pasta med pesto | 53 | 59 | +6,4 |
| Kokt pasta | 69 | 75 | +6,1 |
| To brødskiver med peanøttsmør | 65 | 71 | +6,0 |
| En neve nøtter | 57 | 62 | +5,9 |
| Karamellsaus | 61 | 66 | +4,7 |
| Bruschetta | 67 | 71 | +3,9 |
| Kokt ris | 58 | 62 | +3,8 |
| Brød uten pålegg | 69 | 73 | +3,2 |
| Falafel | 66 | 68 | +2,9 |
| Svinekjøtt med poteter og kål | 54 | 45 | −8,7 |
| Sursøt fiskeform med paprika og tomat | 69 | 60 | −8,8 |
| Salsa | 78 | 69 | −8,9 |
| Lapskaus med svin | 62 | 52 | −9,2 |
| Middagssalat med kylling | 58 | 48 | −9,4 |
| Pico de gallo | 77 | 67 | −9,9 |
| Ovnsbakt kveite med sitron og timian | 68 | 58 | −10,3 |
| Italiensk kyllinggryte med tomat og sopp | 55 | 45 | −10,5 |
| Kylling med safranris, paprika og erter | 59 | 45 | −13,6 |
| Fiskesuppe med røkt laks og potet | 66 | 49 | −16,7 |

## Omregningen til poeng

«Del av forskjellene» er hvor mye av forskjellene i miljøskår mellom rettene hver delskår står for. Den bør ligne den vedtatte vekten.

| Per kg | Gjennomsnittsmat i verden | Poeng i dag | Varegrupper på 0 i dag |
| --- | --- | --- | --- |
| Klimagasser, kg CO₂e | 3,5 | 57 | 4 av 43 |
| Areal, m² | 7,6 | 50 | 3 av 43 |
| Vann, knapphetsvektet, L-ekv. | 20 006 | 30 | 6 av 43 |
| Forsuring, g SO₂e | 23,3 | 74 | 0 av 43 |
| Overgjødsling, g PO₄e | 17,9 | 78 | 0 av 43 |

**A, dagens omregning**

| Delskår | P10 | Median | P90 | På 0 | På 100 | Vedtatt vekt | Del av forskjellene |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Klimagassutslipp | 30 | 65 | 78 | 0 % | 0 % | 28 % | 35 % |
| Arealbruk | 35 | 55 | 84 | 0 % | 0 % | 17 % | 21 % |
| Avskoging | 57 | 76 | 80 | 0 % | 0 % | 22 % | 12 % |
| Vannbruk | 9 | 36 | 60 | 5 % | 0 % | 11 % | 13 % |
| Forurensning | 54 | 80 | 90 | 0 % | 0 % | 11 % | 11 % |
| Giftstoffer | 50 | 69 | 81 | 0 % | 0 % | 11 % | 8 % |

**A, fra beste til verste tidel av varegruppene**

| Delskår | P10 | Median | P90 | På 0 | På 100 | Vedtatt vekt | Del av forskjellene |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Klimagassutslipp | 25 | 61 | 78 | 0 % | 0 % | 28 % | 31 % |
| Arealbruk | 23 | 46 | 89 | 2 % | 6 % | 17 % | 22 % |
| Avskoging | 57 | 76 | 80 | 0 % | 0 % | 22 % | 9 % |
| Vannbruk | 18 | 41 | 64 | 2 % | 2 % | 11 % | 10 % |
| Forurensning | 14 | 57 | 82 | 3 % | 2 % | 11 % | 16 % |
| Giftstoffer | 8 | 44 | 72 | 6 % | 0 % | 11 % | 13 % |

**A, ny omregning**

| Delskår | P10 | Median | P90 | På 0 | På 100 | Vedtatt vekt | Del av forskjellene |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Klimagassutslipp | 25 | 60 | 76 | 0 % | 0 % | 28 % | 33 % |
| Arealbruk | 33 | 56 | 88 | 0 % | 0 % | 17 % | 21 % |
| Avskoging | 57 | 76 | 80 | 0 % | 0 % | 22 % | 10 % |
| Vannbruk | 29 | 57 | 81 | 0 % | 0 % | 11 % | 12 % |
| Forurensning | 22 | 58 | 79 | 0 % | 0 % | 11 % | 15 % |
| Giftstoffer | 34 | 58 | 75 | 0 % | 0 % | 11 % | 10 % |

**Forslaget (halvt vekt, halvt energi)**

| Delskår | P10 | Median | P90 | På 0 | På 100 | Vedtatt vekt | Del av forskjellene |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Klimagassutslipp | 27 | 56 | 74 | 0 % | 0 % | 28 % | 34 % |
| Arealbruk | 33 | 56 | 84 | 0 % | 0 % | 17 % | 20 % |
| Avskoging | 57 | 76 | 80 | 0 % | 0 % | 22 % | 11 % |
| Vannbruk | 32 | 53 | 72 | 0 % | 0 % | 11 % | 11 % |
| Forurensning | 24 | 58 | 73 | 0 % | 0 % | 11 % | 15 % |
| Giftstoffer | 33 | 56 | 72 | 0 % | 0 % | 11 % | 9 % |

## Dataene

Samme oppskrifter og metode, men andre miljødata. Endringen er mot dagens data.

| Data | I dag: endring, median (spenn) | Rekkefølge | Forslaget: endring, median (spenn) | Rekkefølge | Endres mest |
| --- | --- | --- | --- | --- | --- |
| Vann bare fra Poore & Nemecek (mangler ellers) | 0,0 (−3,1 til +0,4) | 1,00 | −0,1 (−3,5 til +0,1) | 1,00 | Ovnsbakt kveite med sitron og timian |
| Vann bare fra AGRIBALYSE | +4,7 (−0,1 til +9,6) | 0,98 | +1,1 (−4,7 til +7,3) | 0,97 | Osteomelett |
| Hermetiske belgvekster regnet som tørre | 0,0 (0,0 til +3,9) | 1,00 | 0,0 (0,0 til +5,6) | 0,99 | Vegansk chili med bønner og mais |
| Kraft regnet som vann | 0,0 (−6,7 til 0,0) | 0,99 | 0,0 (−6,2 til 0,0) | 1,00 | Fiskesuppe med røkt laks og potet |
| Alle tre rettelsene (vann fra Poore & Nemecek) | 0,0 (−6,9 til +2,6) | 0,98 | 0,0 (−6,2 til +4,2) | 0,99 | Fiskesuppe med røkt laks og potet |
| Medianen for vann, snittet for resten | +2,4 (−0,1 til +7,4) | 0,99 | +2,3 (−0,1 til +5,2) | 0,99 | Linser og brun ris med spisskummen |
| Medianprodusenten i stedet for snittet | +6,2 (+0,4 til +9,5) | 0,98 | +6,7 (+0,6 til +11,7) | 0,98 | Pico de gallo |
| Beste tidel av produsentene | +13,0 (+0,8 til +24,9) | 0,92 | +14,5 (+1,2 til +24,1) | 0,93 | Caprese-salat |
| Verste tidel av produsentene | −8,3 (−11,6 til −0,4) | 0,98 | −8,8 (−13,7 til −0,6) | 0,96 | Kikertgryte med squash og peanøttsmør |
| Norsk klima for dyrevarer | 0,0 (0,0 til +5,4) | 0,99 | 0,0 (0,0 til +4,8) | 1,00 | Sprø ovnsbakt laks med panko |
| Norsk klima for dyrevarer, lavest i spennet | 0,0 (0,0 til +9,4) | 0,99 | 0,0 (0,0 til +9,3) | 0,99 | Speilegg |
| Norsk klima for dyrevarer, høyest i spennet | 0,0 (−0,8 til +5,0) | 1,00 | 0,0 (−0,5 til +4,4) | 1,00 | Sprø ovnsbakt laks med panko |
| Moderat avskogingsrisiko for storfe | 0,0 (0,0 til +1,5) | 1,00 | 0,0 (0,0 til +1,5) | 1,00 | Wokket biff med chili, gulrot og honning |

### Retter som mangler tall

Retter der en del mangler for over 15 % av vekten. Å bruke én vannkilde gir flere hull for vann.

| Del | Dagens data | Rettede data |
| --- | --- | --- |
| Areal | 13 av 66 (Ovnsbakt torsk med kokos, ingefær og mynte 98 %, Guacamole 92 %, Ovnsbakt kveite med sitron og timian 75 %) | 13 av 66 (Ovnsbakt torsk med kokos, ingefær og mynte 98 %, Guacamole 92 %, Krydret kikertsuppe med kokos 85 %) |
| Vann | 0 av 66 | 17 av 66 (Ovnsbakt torsk med kokos, ingefær og mynte 98 %, Guacamole 92 %, Krydret kikertsuppe med kokos 85 %) |
| Forsuring | 13 av 66 (Ovnsbakt torsk med kokos, ingefær og mynte 98 %, Guacamole 92 %, Ovnsbakt kveite med sitron og timian 75 %) | 13 av 66 (Ovnsbakt torsk med kokos, ingefær og mynte 98 %, Guacamole 92 %, Krydret kikertsuppe med kokos 85 %) |
| Overgjødsling | 13 av 66 (Ovnsbakt torsk med kokos, ingefær og mynte 98 %, Guacamole 92 %, Ovnsbakt kveite med sitron og timian 75 %) | 13 av 66 (Ovnsbakt torsk med kokos, ingefær og mynte 98 %, Guacamole 92 %, Krydret kikertsuppe med kokos 85 %) |
| Giftstoffer | 0 av 66 | 0 av 66 |
| Avskoging | 7 av 66 (Ovnsbakt torsk med kokos, ingefær og mynte 93 %, Ovnsbakt kveite med sitron og timian 75 %, Krydret kikertsuppe med kokos 70 %) | 8 av 66 (Ovnsbakt torsk med kokos, ingefær og mynte 93 %, Krydret kikertsuppe med kokos 85 %, Ovnsbakt kveite med sitron og timian 83 %) |

### Norske klimatall

Kunnskaps overslag for melk, ost, egg, kjøtt og laks ([norske-data.md](norske-data.md)). De er ikke kontrollert mot originalene. Rettene der de betyr mest:

| Rett | I dag | I dag, norske tall | Forslaget | Forslaget, norske tall |
| --- | --- | --- | --- | --- |
| Sprø ovnsbakt laks med panko | 40 | 45 | 40 | 45 |
| Laks trukket i rødvin og tomat | 44 | 49 | 42 | 47 |
| Osteomelett | 29 | 34 | 30 | 34 |
| Ovnsbakt kylling med paprika og fløte | 38 | 42 | 32 | 36 |
| Ertesuppe med røkt svinenakke | 41 | 45 | 40 | 44 |
| Caprese-salat | 40 | 44 | 35 | 38 |
| Gresk salat med vannmelon og feta | 43 | 47 | 42 | 45 |
| Spagetti med laks, fløtesaus og dill | 54 | 57 | 54 | 58 |
| Ovnsbakt laks med chilisaus, ris og grønnsaker | 53 | 56 | 51 | 55 |
| Italiensk kyllinggryte med tomat og sopp | 55 | 59 | 45 | 48 |

## Følger for resten av appen

Hovedretter regnes med tilbehør, som i appen. Helse, dyrevelferd, pris, vekter og nivågrenser er som i dag. Retter som mangler en skår, er ikke med. De nye metodene er regnet med rettede data, fordi dataene rettes samtidig.

| Metode | Miljø: lav / middels / god | Typisk endring i miljø | Miljø, endring | Over 5 poeng | Etikk: lav / middels / god | Etikk, endring | Etikk, samme rekkefølge | Miljø under 15 | Like topp ti, «Mest for pengene» | Ny verdi i menyforslag | Ny verdi i menyforslag, miljø først |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A, dagens omregning | 4 / 28 / 34 | 0,0 | 0,0 | 0 av 66 | 0 / 16 / 50 | 0,0 | 1,00 | 0 | 10 av 10 | 0 av 40 | 0 av 37 |
| Kilo, ny omregning, rettede data | 5 / 37 / 24 | 2,7 | −11,9 til +1,9 | 5 av 66 | 0 / 20 / 46 | −5,1 til +0,8 | 0,99 | 0 | 9 av 10 | 10 av 40 | 10 av 37 |
| Mengde mat, rettede data | 5 / 38 / 23 | 4,0 | −13,6 til +3,9 | 27 av 66 | 0 / 19 / 47 | −5,9 til +1,6 | 0,98 | 0 | 9 av 10 | 9 av 40 | 14 av 37 |

**Ti øverste hovedretter, «Mest for pengene»**

| Plass | A, dagens omregning | Kilo, ny omregning, rettede data | Mengde mat, rettede data |
| --- | --- | --- | --- |
| 1 | Koshary med ris, linser, makaroni og tomatsaus | Ris med svarte bønner, tomat og chili | Rød linsesuppe |
| 2 | Linser og brun ris med spisskummen | Rød linsesuppe | Koshary med ris, linser, makaroni og tomatsaus |
| 3 | Ris med svarte bønner, tomat og chili | Koshary med ris, linser, makaroni og tomatsaus | Linser og brun ris med spisskummen |
| 4 | Rød linsesuppe | Linser og brun ris med spisskummen | Ris med svarte bønner, tomat og chili |
| 5 | Bønnegryte med paprika og ris | Karrigryte med potet og kikerter | Bønnegryte med paprika og ris |
| 6 | Dal med løk og gurkemeie | Bønnegryte med paprika og ris | Dal med løk og gurkemeie |
| 7 | Karrigryte med potet og kikerter | Dal med løk og gurkemeie | Karrigryte med potet og kikerter |
| 8 | Linsesuppe med bygg og tomat | Linsesuppe med bygg og tomat | Falafel |
| 9 | Falafel | Falafel | Linsesuppe med bygg og tomat |
| 10 | Kikertgryte med squash og peanøttsmør | Pasta med svarte bønner, mais og tacokrydder | Pasta med svarte bønner, mais og tacokrydder |

**Hovedretter som får ny verdi i menyforslagene når miljø settes først**

Regnet med appens egen regel, der pris teller 20 % og verdien går i trinn på 5. Retter uten pris eller med en foreløpig skår får ingen verdi.

| Rett | A, dagens omregning | Kilo, ny omregning, rettede data | Mengde mat, rettede data |
| --- | --- | --- | --- |
| Amerikanske pannekaker | 75 | 70 | 70 |
| Auberginepanne med kikerter og brokkoli | 80 | 75 | 75 |
| Fiskesuppe med røkt laks og potet | 70 | 70 | 65 |
| Frikadeller av kalv og svin | 55 | 55 | 50 |
| Frittata med asparges | 65 | 60 | 60 |
| Italiensk kyllinggryte med tomat og sopp | 55 | 50 | 50 |
| Kikertgryte med potet, safran og røkt paprika | 80 | 75 | 75 |
| Kikertgryte med squash og peanøttsmør | 80 | 80 | 75 |
| Kikertomelett med gurkemeie | 75 | 75 | 70 |
| Kylling i folie med appelsin, spinat og cherrytomater | 55 | 55 | 50 |
| Kylling med safranris, paprika og erter | 60 | 55 | 55 |
| Lasagne | 60 | 55 | 55 |
| Ovnsbakt kylling med paprika og fløte | 50 | 50 | 45 |
| Ovnsbakt torsk med kokos, ingefær og mynte | 65 | 60 | 60 |
| Pasta med spinat og pekannøtter | 70 | 65 | 70 |
| Ris med tofu, mandler og cashewnøtter | 70 | 65 | 70 |

## Alle rettene

| Rett | A, dagens omregning | A, ny omregning | Forslaget (halvt vekt, halvt energi) | B | C | D | E | F2 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Amerikanske pannekaker | 60 | 57 | 56 | 52 | 55 | 61 | 69 | 47 |
| Arme riddere | 61 | 57 | 59 | 55 | 64 | 74 | 80 | 58 |
| Auberginepanne med kikerter og brokkoli | 73 | 72 | 67 | 74 | 56 | 61 | 68 | 61 |
| Bananbrød | 67 | 65 | 68 | 62 | 76 | 84 | 88 | 57 |
| Brun ris med kalkunkjøttdeig og tomat | 51 | 46 | 45 | 47 | 44 | 38 | 46 | 43 |
| Bruschetta | 67 | 65 | 71 | 64 | 77 | 92 | 94 | 53 |
| Bønnegryte med paprika og ris | 64 | 61 | 64 | 77 | 67 | 66 | 70 | 66 |
| Caprese-salat | 40 | 36 | 35 | 36 | 34 | 58 | 65 | 30 |
| Coleslaw (kålsalat) | 82 | 82 | 77 | 82 | 57 | 83 | 87 | 64 |
| Dal med løk og gurkemeie | 60 | 56 | 61 | 69 | 68 | 78 | 70 | 68 |
| Eggerøre | 52 | 48 | 49 | 48 | 54 | 51 | 59 | 64 |
| Ertesuppe med røkt svinenakke | 41 | 36 | 40 | 55 | 46 | 47 | 49 | 40 |
| Falafel | 66 | 63 | 68 | 67 | 74 | 69 | 70 | 72 |
| Fiskegryte med potet, paprika og tomat | 66 | 64 | 61 | 63 | 54 | 45 | 53 | 63 |
| Fiskesuppe med røkt laks og potet | 66 | 64 | 55 | 63 | 23 | 46 | 51 | 44 |
| Frikadeller av kalv og svin | 32 | 29 | 29 | 24 | 32 | 34 | 37 | 30 |
| Frittata med asparges | 56 | 51 | 52 | 49 | 53 | 59 | 60 | 62 |
| Gazpacho | 75 | 75 | 70 | 77 | 55 | 68 | 75 | 62 |
| Gresk salat med vannmelon og feta | 43 | 40 | 42 | 39 | 45 | 50 | 57 | 31 |
| Grønnsaksuppe | 83 | 84 | 79 | 93 | 53 | 93 | 95 | 74 |
| Guacamole | 61 | 59 | 62 | 58 | 63 | 80 | 84 | 48 |
| Gulrotsuppe | 76 | 76 | 71 | 85 | 54 | 82 | 86 | 70 |
| Havregrøt | 59 | 56 | 53 | 71 | 45 | 60 | 68 | 45 |
| Italiensk kyllinggryte med tomat og sopp | 55 | 51 | 45 | 48 | 28 | 31 | 38 | 41 |
| Karrigryte med potet og kikerter | 70 | 68 | 70 | 74 | 72 | 71 | 75 | 55 |
| Kikertgryte med potet, safran og røkt paprika | 76 | 76 | 70 | 75 | 52 | 53 | 62 | 60 |
| Kikertgryte med squash og peanøttsmør | 73 | 72 | 67 | 74 | 59 | 60 | 68 | 58 |
| Kikertomelett med gurkemeie | 62 | 62 | 61 | 59 | 62 | 52 | 57 | 61 |
| Koshary med ris, linser, makaroni og tomatsaus | 61 | 58 | 62 | 73 | 68 | 67 | 72 | 68 |
| Krydret kikertsuppe med kokos | 79 | 78 | 75 | 78 | 72 | 74 | 68 | 68 |
| Krydret tomatsuppe | 64 | 61 | 63 | 61 | 65 | 44 | 53 | 42 |
| Kylling i folie med appelsin, spinat og cherrytomater | 54 | 49 | 46 | 52 | 38 | 34 | 43 | 44 |
| Kylling med safranris, paprika og erter | 59 | 55 | 51 | 50 | 42 | 32 | 41 | 37 |
| Laks trukket i rødvin og tomat | 44 | 40 | 42 | 35 | 46 | 41 | 44 | 48 |
| Lasagne | 52 | 48 | 48 | 47 | 48 | 32 | 41 | 48 |
| Linseburgere med gulrot og persille | 63 | 60 | 65 | 67 | 71 | 66 | 68 | 69 |
| Linser og brun ris med spisskummen | 58 | 54 | 61 | 75 | 68 | 67 | 70 | 63 |
| Linsesuppe med bygg og tomat | 67 | 65 | 63 | 80 | 60 | 70 | 70 | 69 |
| Osteomelett | 29 | 27 | 30 | 24 | 38 | 38 | 44 | 44 |
| Ovnsbakt kveite med sitron og timian | 68 | 66 | 63 | 61 | 59 | 63 | 65 | 73 |
| Ovnsbakt kylling med paprika og fløte | 38 | 33 | 32 | 28 | 31 | 33 | 36 | 34 |
| Ovnsbakt laks med chilisaus, ris og grønnsaker | 53 | 48 | 51 | 59 | 56 | 47 | 53 | 51 |
| Ovnsbakt lysing med urter og pinjekjerner | 63 | 61 | 58 | 58 | 53 | 61 | 65 | 63 |
| Ovnsbakt torsk med kokos, ingefær og mynte | 64 | 62 | 60 | 57 | 59 | 67 | 62 | 69 |
| Ovnsbakte poteter med hvitløk | 79 | 81 | 79 | 81 | 74 | 84 | 88 | 68 |
| Ovnsbakte rotgrønnsaker | 81 | 82 | 78 | 82 | 60 | 80 | 85 | 76 |
| Pasta med spinat og pekannøtter | 58 | 54 | 58 | 62 | 62 | 53 | 60 | 59 |
| Pasta med svarte bønner, mais og tacokrydder | 71 | 71 | 68 | 75 | 65 | 59 | 67 | 60 |
| Picadillo med rosiner og oliven | 39 | 35 | 35 | 37 | 36 | 25 | 32 | 33 |
| Pico de gallo | 77 | 76 | 67 | 76 | 4 | 92 | 94 | 59 |
| Potetmos | 79 | 79 | 77 | 79 | 74 | 81 | 86 | 69 |
| Ris med svarte bønner, tomat og chili | 66 | 64 | 59 | 69 | 51 | 58 | 66 | 50 |
| Ris med tofu, mandler og cashewnøtter | 53 | 49 | 55 | 57 | 65 | 56 | 62 | 48 |
| Rød linsegryte med gulrot | 68 | 66 | 66 | 66 | 66 | 77 | 82 | 74 |
| Rød linsesuppe | 67 | 64 | 64 | 84 | 65 | 76 | 74 | 70 |
| Salsa | 78 | 77 | 69 | 77 | 20 | 93 | 95 | 68 |
| Spagetti med laks, fløtesaus og dill | 54 | 49 | 54 | 52 | 61 | 50 | 56 | 49 |
| Speilegg | 52 | 48 | 47 | 48 | 46 | 82 | 86 | 67 |
| Sprø ovnsbakt laks med panko | 40 | 36 | 40 | 32 | 48 | 43 | 45 | 47 |
| Sursøt fiskeform med paprika og tomat | 69 | 67 | 61 | 67 | 47 | 54 | 55 | 66 |
| Søtpotetfries med lønnesirup | 81 | 81 | 81 | 79 | 83 | 85 | 88 | 78 |
| Tabbouleh | 66 | 63 | 65 | 70 | 67 | 80 | 84 | 61 |
| Timatim fitfit (etiopisk tomatsalat) | 71 | 70 | 64 | 70 | 48 | 83 | 87 | 51 |
| Tzatziki | 66 | 64 | 58 | 58 | 39 | 79 | 84 | 38 |
| Vegansk chili med bønner og mais | 71 | 69 | 65 | 67 | 57 | 64 | 68 | 64 |
| Wokket biff med chili, gulrot og honning | 33 | 30 | 29 | 26 | 30 | 31 | 36 | 27 |
| Tomatsuppe | 75 | 74 | 68 | 82 | 45 | 75 | 80 | 59 |
| Lapskaus med svin | 62 | 58 | 52 | 64 | 39 | 43 | 52 | 49 |
| Linsesuppe | 69 | 67 | 67 | 85 | 66 | 80 | 84 | 74 |
| Fiskesuppe med torsk | 61 | 58 | 54 | 63 | 43 | 43 | 52 | 54 |
| Grønn salat | 80 | 80 | 73 | 80 | 36 | 87 | 91 | 61 |
| Gulrotråkost | 86 | 86 | 81 | 86 | 38 | 94 | 96 | 87 |
| Dampet brokkoli | 82 | 83 | 77 | 83 | 33 | 93 | 95 | 82 |
| Middagssalat med kylling | 58 | 53 | 48 | 51 | 36 | 52 | 60 | 42 |
| Kokte poteter | 85 | 86 | 84 | 86 | 74 | 91 | 93 | 75 |
| Kokt ris | 58 | 54 | 62 | 75 | 70 | 83 | 87 | 21 |
| Kokt pasta | 69 | 68 | 75 | 84 | 82 | 87 | 90 | 59 |
| Brød uten pålegg | 69 | 68 | 73 | 68 | 77 | 87 | 90 | 54 |
| Havregrøt med melk | 59 | 56 | 52 | 55 | 41 | 58 | 66 | 43 |
| Bønnechili med ris | 69 | 67 | 62 | 69 | 50 | 49 | 58 | 56 |
| Linsegryte med ris | 67 | 64 | 63 | 74 | 62 | 60 | 68 | 65 |
| Tofuwok med ris | 66 | 64 | 63 | 71 | 62 | 61 | 69 | 60 |
| Plantebasert burger | 63 | 62 | 63 | 60 | 68 | 62 | 70 | 63 |
| Hummus | 59 | 55 | 62 | 55 | 63 | 84 | 87 | 57 |
| To kokte egg | 52 | 48 | 47 | 48 | 46 | 69 | 75 | 67 |
| Vanlig osteomelett | 40 | 35 | 37 | 33 | 42 | 49 | 57 | 54 |
| Omelett uten ost | 52 | 48 | 47 | 46 | 48 | 66 | 72 | 66 |
| To brødskiver med gulost | 45 | 41 | 47 | 40 | 56 | 58 | 64 | 43 |
| Yoghurt med havre og bær | 61 | 58 | 54 | 58 | 45 | 57 | 65 | 48 |
| Pizza med mozzarella | 48 | 43 | 48 | 45 | 54 | 43 | 50 | 45 |
| Laks med poteter og brokkoli | 57 | 53 | 51 | 51 | 49 | 38 | 46 | 54 |
| Torsk med poteter og gulrot | 72 | 71 | 67 | 69 | 58 | 60 | 67 | 70 |
| Kylling med ris og brokkoli | 53 | 48 | 47 | 53 | 45 | 46 | 54 | 40 |
| Svinekjøtt med poteter og kål | 54 | 49 | 45 | 45 | 39 | 36 | 44 | 36 |
| Kjøttkaker med poteter og erter | 40 | 36 | 34 | 33 | 30 | 22 | 30 | 33 |
| Biff med poteter og salat | 35 | 32 | 31 | 30 | 29 | 21 | 29 | 28 |
| Taco med kjøttdeig | 35 | 31 | 33 | 32 | 38 | 28 | 35 | 32 |
| Spagetti bolognese | 46 | 41 | 39 | 44 | 35 | 28 | 35 | 36 |
| En neve nøtter | 57 | 52 | 62 | 52 | 75 | 85 | 88 | 72 |
| To brødskiver med peanøttsmør | 65 | 63 | 71 | 63 | 79 | 80 | 84 | 61 |
| Pasta med pesto | 53 | 48 | 59 | 62 | 69 | 62 | 68 | 52 |
| Majones som tilbehør | 67 | 65 | 79 | 65 | 89 | 97 | 98 | 78 |
| Sukkerkake | 61 | 57 | 64 | 55 | 75 | 81 | 85 | 57 |
| Vafler | 58 | 54 | 56 | 52 | 63 | 58 | 65 | 53 |
| Riskrem | 57 | 54 | 53 | 52 | 52 | 55 | 63 | 28 |
| Fruktsalat | 75 | 76 | 69 | 75 | 46 | 83 | 87 | 51 |
| Karamellsaus | 61 | 58 | 68 | 55 | 79 | 87 | 90 | 38 |
