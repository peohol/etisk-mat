# Simulering av porsjonsmodellene

Laget av `pnpm porsjoner:utred simuler`, ikke rediger for hånd. 38 retter på nettstedet, med de samme prisene, næringstallene og
parameterne i «Mest for pengene» i alle modellene. Forklaringen står i [utredningen](README.md).

| Modell | Hva den gjør |
| --- | --- |
| A | Dagens porsjoner |
| B | Dagens etter retting av feil |
| C | Lik energi per måltid |
| D | Energiintervall og vurdering |
| E | Kombinert modell |

B–E bygger på de rettede oppskriftene. Et porsjonstall er alltid helt, så ingen modell treffer referansen nøyaktig.

## Grensene som er brukt

| Mål | Lavest | Referanse | Høyest |
| --- | --- | --- | --- |
| Energi, frokost (kcal) | 250 | 400 | 550 |
| Energi, lunsj (kcal) | 350 | 500 | 700 |
| Energi, middag (kcal) | 400 | 600 | 800 |
| Energi, kveldsmat (kcal) | 150 | 250 | 450 |
| Energi, mellommåltid (kcal) | 100 | 200 | 350 |
| Hoveddelens andel når retten trenger tilbehør | 0,45 | 0,55 | 0,70 |
| Ferdig mat, et helt måltid alene (g) | 300 | 450 | 600 |
| Ferdig mat, hoveddelen av et måltid, men trenger noe ved siden av (g) | 150 | 300 | 450 |
| Ferdig mat, spises sammen med noe annet (g) | 25 | 150 | 200 |
| Ferdig mat, ikke en del av et hovedmåltid, som dessert, snacks og kaffebakst (g) | 40 | 100 | 350 |

## Fordeling

| Gruppe | Retter | Modell | kcal: lavest | median | høyest | Høyest delt på lavest | Kr: median | høyest |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Alle | 38 | A | 11 | 314 | 1309 | 119,0 | 24 | 79 |
| Alle | 38 | B | 13 | 308 | 1296 | 99,7 | 20 | 79 |
| Alle | 38 | C | 79 | 522 | 690 | 8,7 | 38 | 146 |
| Alle | 38 | D | 13 | 428 | 713 | 54,8 | 24 | 146 |
| Alle | 38 | E | 13 | 321 | 713 | 54,8 | 19 | 79 |
| Hovedretter | 23 | A | 157 | 393 | 1309 | 8,3 | 31 | 79 |
| Hovedretter | 23 | B | 157 | 393 | 1296 | 8,3 | 31 | 79 |
| Hovedretter | 23 | C | 333 | 583 | 690 | 2,1 | 39 | 146 |
| Hovedretter | 23 | D | 251 | 509 | 713 | 2,8 | 33 | 146 |
| Hovedretter | 23 | E | 238 | 421 | 713 | 3,0 | 30 | 79 |
| Hovedretter til middag | 20 | A | 157 | 418 | 1309 | 8,3 | 39 | 79 |
| Hovedretter til middag | 20 | B | 157 | 415 | 1296 | 8,3 | 39 | 79 |
| Hovedretter til middag | 20 | C | 476 | 593 | 690 | 1,4 | 43 | 146 |
| Hovedretter til middag | 20 | D | 399 | 530 | 713 | 1,8 | 40 | 146 |
| Hovedretter til middag | 20 | E | 238 | 438 | 713 | 3,0 | 33 | 79 |
| Selvstendige middager | 13 | A | 157 | 517 | 1309 | 8,3 | 30 | 79 |
| Selvstendige middager | 13 | B | 157 | 542 | 1296 | 8,3 | 30 | 78 |
| Selvstendige middager | 13 | C | 505 | 602 | 690 | 1,4 | 36 | 63 |
| Selvstendige middager | 13 | D | 399 | 565 | 713 | 1,8 | 32 | 63 |
| Selvstendige middager | 13 | E | 314 | 542 | 713 | 2,3 | 27 | 63 |
| Middager som trenger tilbehør | 7 | A | 238 | 325 | 509 | 2,1 | 56 | 79 |
| Middager som trenger tilbehør | 7 | B | 238 | 325 | 509 | 2,1 | 56 | 79 |
| Middager som trenger tilbehør | 7 | C | 476 | 548 | 679 | 1,4 | 83 | 146 |
| Middager som trenger tilbehør | 7 | D | 400 | 504 | 591 | 1,5 | 63 | 146 |
| Middager som trenger tilbehør | 7 | E | 238 | 325 | 509 | 2,1 | 56 | 79 |
| Hele middagen, med tilbehøret retten trenger | 20 | A | 157 | 496 | 1334 | 8,5 | – | – |
| Hele middagen, med tilbehøret retten trenger | 20 | B | 157 | 533 | 1321 | 8,4 | – | – |
| Hele middagen, med tilbehøret retten trenger | 20 | C | 505 | 633 | 849 | 1,7 | – | – |
| Hele middagen, med tilbehøret retten trenger | 20 | D | 399 | 616 | 749 | 1,9 | – | – |
| Hele middagen, med tilbehøret retten trenger | 20 | E | 314 | 533 | 738 | 2,4 | – | – |

## Endringer fra i dag

| Modell | Nytt porsjonstall | Endret minst 25 % | Største økning | Største reduksjon | Utenfor kontrollen |
| --- | --- | --- | --- | --- | --- |
| B. Dagens etter retting av feil | 0 | 0 | ×1,23 (Fiskegryte med potet, paprika og tomat) | ×0,89 (Potetmos) | 11 |
| C. Lik energi per måltid | 34 | 32 | ×10,14 (Salsa) | ×0,46 (Ris med tofu, mandler og cashewnøtter) | 23 |
| D. Energiintervall og vurdering | 15 | 11 | ×4,01 (Ris med svarte bønner, tomat og chili) | ×0,46 (Ris med tofu, mandler og cashewnøtter) | 9 |
| E. Kombinert modell | 10 | 9 | ×2,00 (Ris med svarte bønner, tomat og chili) | ×0,46 (Ris med tofu, mandler og cashewnøtter) | 4 |

## Hver rett

Plass er rangeringen i «Mest for pengene» blant alle rettene.

| Rett | Rolle i måltidet | Porsjoner A | Porsjoner B | Porsjoner C | Porsjoner D | Porsjoner E | kcal A | kcal B | kcal C | kcal D | kcal E | Kr A | Kr E | Plass A | Plass E | Signal i dag |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Amerikanske pannekaker | trenger tilbehør | 3 | 3 | 2 | 2 | 2 | 222 | 222 | 333 | 333 | 333 | 4 | 6 | 20 | 20 | lite mat |
| Arme riddere | trenger tilbehør | 3 | 3 | 1 | 2 | 2 | 167 | 167 | 502 | 251 | 251 | 7 | 10 | 21 | 21 | lite energi, lite mat |
| Auberginepanne med kikerter og brokkoli | selvstendig | 4 | 4 | 2 | 3 | 4 | 347 | 347 | 505 | 399 | 347 | 31 | 31 | 12 | 12 | – |
| Bananbrød | annet | 12 | 12 | 15 | 12 | 12 | 251 | 251 | 201 | 251 | 251 | 5 | 5 | 24 | 25 | – |
| Bruschetta | annet | 8 | 8 | 2 | 8 | 8 | 105 | 105 | 420 | 105 | 105 | 3 | 3 | 10 | 10 | – |
| Caprese-salat | annet | 2 | 2 | 1 | 2 | 2 | 126 | 126 | 207 | 126 | 126 | 13 | 13 | 26 | 28 | – |
| Falafel | selvstendig | 6 | 6 | 5 | 6 | 6 | 587 | 542 | 616 | 542 | 542 | 18 | 17 | 8 | 7 | – |
| Fiskegryte med potet, paprika og tomat | selvstendig | 4 | 4 | 4 | 4 | 4 | 475 | 583 | 583 | 583 | 583 | 59 | 63 | 27 | 27 | – |
| Frikadeller av kalv og svin | trenger tilbehør | 4 | 4 | 3 | 3 | 4 | 378 | 378 | 504 | 504 | 378 | 42 | 42 | 35 | 36 | – |
| Frittata med asparges | trenger tilbehør | 4 | 4 | 2 | 3 | 4 | 325 | 325 | 548 | 400 | 325 | 35 | 35 | 25 | 26 | lite energi |
| Gazpacho | annet | 4 | 4 | 2 | 4 | 4 | 250 | 250 | 398 | 250 | 250 | 31 | 31 | 16 | 15 | – |
| Gresk salat med vannmelon og feta | tilbehør | 2 | 2 | 3 | 2 | 4 | 634 | 634 | 423 | 634 | 317 | 59 | 30 | 34 | 30 | mye mat |
| Grønnsaksuppe | annet | 7 | 7 | 1 | 7 | 7 | 46 | 46 | 324 | 46 | 46 | 10 | 10 | 3 | 3 | – |
| Guacamole | tilbehør | 6 | 6 | 3 | 6 | 8 | 254 | 254 | 508 | 254 | 190 | 16 | 12 | 19 | 18 | mye mat |
| Gulrotsuppe | annet | 6 | 6 | 2 | 6 | 6 | 126 | 122 | 367 | 122 | 122 | 8 | 8 | 17 | 17 | – |
| Italiensk kyllinggryte med tomat og sopp | trenger tilbehør | 4 | 4 | 3 | 3 | 4 | 368 | 368 | 491 | 491 | 368 | 62 | 62 | 33 | 35 | – |
| Karrigryte med potet og kikerter | selvstendig | 5 | 5 | 3 | 5 | 5 | 442 | 437 | 602 | 437 | 437 | 13 | 12 | 13 | 13 | – |
| Kikertgryte med squash og peanøttsmør | selvstendig | 6 | 6 | 3 | 5 | 6 | 393 | 393 | 597 | 434 | 393 | 27 | 27 | 9 | 9 | – |
| Koshary med ris, linser, makaroni og tomatsaus | selvstendig | 7 | 7 | 4 | 5 | 5 | 309 | 314 | 549 | 439 | 439 | 7 | 10 | 6 | 5 | lite energi, lite mat |
| Kylling i folie med appelsin, spinat og cherrytomater | trenger tilbehør | 4 | 4 | 2 | 2 | 4 | 284 | 284 | 569 | 569 | 284 | 56 | 56 | 32 | 34 | – |
| Lasagne | selvstendig | 4 | 4 | 6 | 5 | 5 | 891 | 891 | 594 | 713 | 713 | 62 | 50 | 30 | 29 | mye energi, mye mat |
| Osteomelett | selvstendig | 2 | 2 | 2 | 2 | 2 | 421 | 421 | 421 | 421 | 421 | 21 | 21 | 37 | 37 | – |
| Ovnsbakt laks med chilisaus, ris og grønnsaker | selvstendig | 3 | 3 | 3 | 3 | 3 | 604 | 603 | 603 | 603 | 603 | 44 | 44 | 29 | 32 | – |
| Ovnsbakt lysing med urter og pinjekjerner | trenger tilbehør | 2 | 2 | 1 | 1 | 2 | 301 | 301 | 591 | 591 | 301 | 79 | 79 | 31 | 33 | – |
| Pasta med spinat og pekannøtter | selvstendig | 5 | 5 | 5 | 5 | 5 | 637 | 637 | 637 | 637 | 637 | 30 | 30 | 22 | 23 | – |
| Pasta med svarte bønner, mais og tacokrydder | selvstendig | 4 | 4 | 3 | 4 | 4 | 517 | 517 | 690 | 517 | 517 | 27 | 27 | 11 | 11 | – |
| Pico de gallo | tilbehør | 6 | 6 | 1 | 6 | 6 | 11 | 13 | 79 | 13 | 13 | 5 | 6 | 2 | 2 | – |
| Potetmos | tilbehør | 4 | 4 | 2 | 4 | 4 | 318 | 282 | 564 | 282 | 282 | 11 | 9 | 15 | 16 | – |
| Ris med svarte bønner, tomat og chili | selvstendig | 4 | 4 | 1 | 1 | 2 | 157 | 157 | 629 | 629 | 314 | 8 | 17 | 4 | 6 | lite energi, lite mat |
| Ris med tofu, mandler og cashewnøtter | selvstendig | 1 | 1 | 2 | 2 | 2 | 1216 | 1130 | 565 | 565 | 565 | 53 | 26 | 28 | 24 | mye energi |
| Rød linsesuppe | trenger tilbehør | 4 | 4 | 2 | 2 | 4 | 238 | 238 | 476 | 476 | 238 | 7 | 7 | 5 | 4 | – |
| Salsa | tilbehør | 10 | 10 | 1 | 10 | 10 | 14 | 14 | 142 | 14 | 14 | 7 | 7 | 1 | 1 | – |
| Spagetti med laks, fløtesaus og dill | selvstendig | 2 | 2 | 4 | 4 | 4 | 1309 | 1296 | 648 | 648 | 648 | 79 | 39 | 36 | 31 | mye energi, mye mat |
| Sprø ovnsbakt laks med panko | trenger tilbehør | 4 | 4 | 3 | 4 | 4 | 509 | 509 | 679 | 509 | 509 | 63 | 63 | 38 | 38 | – |
| Søtpotetfries med lønnesirup | tilbehør | 4 | 4 | 3 | 4 | 4 | 381 | 381 | 507 | 381 | 381 | 26 | 26 | 18 | 19 | – |
| Tabbouleh | tilbehør | 8 | 8 | 3 | 8 | 8 | 201 | 201 | 535 | 201 | 201 | 15 | 15 | 14 | 14 | – |
| Timatim fitfit (etiopisk tomatsalat) | tilbehør | 4 | 4 | 1 | 4 | 4 | 91 | 84 | 336 | 84 | 84 | 11 | 10 | 7 | 8 | – |
| Tzatziki | tilbehør | 4 | 4 | 1 | 4 | 6 | 142 | 135 | 538 | 135 | 90 | 27 | 12 | 23 | 22 | mye mat |

## «Mest for pengene»

| Retter som sammenlignes | Modell | Samsvar med A | Plasser flyttet i snitt | Største flytting | Fem øverste |
| --- | --- | --- | --- | --- | --- |
| Alle (38) | A | 1,00 | 0,0 | – | Salsa, Pico de gallo, Grønnsaksuppe, Ris med svarte bønner, Rød linsesuppe |
| Alle (38) | B | 1,00 | 0,2 | 1 (Caprese-salat) | Salsa, Pico de gallo, Grønnsaksuppe, Ris med svarte bønner, Rød linsesuppe |
| Alle (38) | C | 0,77 | 5,8 | 23 (Salsa) | Rød linsesuppe, Koshary med ris, Falafel, Bruschetta, Karrigryte med potet og kikerter |
| Alle (38) | D | 0,96 | 2,1 | 11 (Ris med svarte bønner, tomat og chili) | Salsa, Pico de gallo, Grønnsaksuppe, Koshary med ris, Rød linsesuppe |
| Alle (38) | E | 0,99 | 1,1 | 5 (Spagetti med laks, fløtesaus og dill) | Salsa, Pico de gallo, Grønnsaksuppe, Rød linsesuppe, Koshary med ris |
| Hovedretter (23) | A | 1,00 | 0,0 | – | Ris med svarte bønner, Rød linsesuppe, Koshary med ris, Falafel, Kikertgryte med squash og peanøttsmør |
| Hovedretter (23) | B | 1,00 | 0,1 | 1 (Osteomelett) | Ris med svarte bønner, Rød linsesuppe, Koshary med ris, Falafel, Kikertgryte med squash og peanøttsmør |
| Hovedretter (23) | C | 0,89 | 2,4 | 6 (Spagetti med laks, fløtesaus og dill) | Rød linsesuppe, Koshary med ris, Falafel, Karrigryte med potet og kikerter, Ris med svarte bønner |
| Hovedretter (23) | D | 0,92 | 2,0 | 6 (Ris med svarte bønner, tomat og chili) | Koshary med ris, Rød linsesuppe, Falafel, Pasta med svarte bønner, Karrigryte med potet og kikerter |
| Hovedretter (23) | E | 0,98 | 0,9 | 5 (Spagetti med laks, fløtesaus og dill) | Rød linsesuppe, Koshary med ris, Ris med svarte bønner, Falafel, Kikertgryte med squash og peanøttsmør |
| Hovedretter til middag (20) | A | 1,00 | 0,0 | – | Ris med svarte bønner, Rød linsesuppe, Koshary med ris, Falafel, Kikertgryte med squash og peanøttsmør |
| Hovedretter til middag (20) | B | 1,00 | 0,0 | – | Ris med svarte bønner, Rød linsesuppe, Koshary med ris, Falafel, Kikertgryte med squash og peanøttsmør |
| Hovedretter til middag (20) | C | 0,88 | 2,3 | 6 (Spagetti med laks, fløtesaus og dill) | Rød linsesuppe, Koshary med ris, Falafel, Karrigryte med potet og kikerter, Ris med svarte bønner |
| Hovedretter til middag (20) | D | 0,89 | 2,1 | 6 (Ris med svarte bønner, tomat og chili) | Koshary med ris, Rød linsesuppe, Falafel, Pasta med svarte bønner, Karrigryte med potet og kikerter |
| Hovedretter til middag (20) | E | 0,97 | 1,0 | 5 (Spagetti med laks, fløtesaus og dill) | Rød linsesuppe, Koshary med ris, Ris med svarte bønner, Falafel, Kikertgryte med squash og peanøttsmør |
| Selvstendige middager (13) | A | 1,00 | 0,0 | – | Ris med svarte bønner, Koshary med ris, Falafel, Kikertgryte med squash og peanøttsmør, Pasta med svarte bønner |
| Selvstendige middager (13) | B | 1,00 | 0,0 | – | Ris med svarte bønner, Koshary med ris, Falafel, Kikertgryte med squash og peanøttsmør, Pasta med svarte bønner |
| Selvstendige middager (13) | C | 0,82 | 2,0 | 4 (Karrigryte med potet og kikerter) | Koshary med ris, Falafel, Karrigryte med potet og kikerter, Ris med svarte bønner, Pasta med svarte bønner |
| Selvstendige middager (13) | D | 0,86 | 1,5 | 5 (Ris med svarte bønner, tomat og chili) | Koshary med ris, Falafel, Pasta med svarte bønner, Karrigryte med potet og kikerter, Kikertgryte med squash og peanøttsmør |
| Selvstendige middager (13) | E | 0,97 | 0,6 | 2 (Ovnsbakt laks med chilisaus, ris og grønnsaker) | Koshary med ris, Ris med svarte bønner, Falafel, Kikertgryte med squash og peanøttsmør, Pasta med svarte bønner |

## Skårene

| Modell | Helse: største endring | Etikk: største endring |
| --- | --- | --- |
| C mot B | −3,1 (Ovnsbakt lysing med urter og pinjekjerner) | −2,5 (Ovnsbakt lysing med urter og pinjekjerner) |
| D mot B | −3,1 (Ovnsbakt lysing med urter og pinjekjerner) | −2,5 (Ovnsbakt lysing med urter og pinjekjerner) |
| E mot B | 0,8 (Tzatziki) | 0,3 (Tzatziki) |

Når bare porsjonstallet endres, og innholdet i retten er det samme (største endring i poeng):

| Endring | Helse | Miljø | Dyrevelferd | Etikk |
| --- | --- | --- | --- | --- |
| Halvt porsjonstall | 1,8 | 0,0 | 0,0 | 0,5 |
| Dobbelt porsjonstall | 1,8 | 0,0 | 0,0 | 0,6 |

## Eget kcal-mål

**Hele måltider (13 retter til middag)**

| Mål | Måte å regne på | Skalering av retten | Mer enn doblet eller halvert | kcal fra retten |
| --- | --- | --- | --- | --- |
| 400 kcal | A, målet gjelder hver rett (som i dag) | ×0,31–2,55 | 4 | 400–400 |
| 400 kcal | E, målet gjelder hver rett | ×0,56–1,27 | 0 | 400–400 |
| 400 kcal | E, målet gjelder måltidet | ×0,56–1,27 | 0 | 399–400 |
| 600 kcal | A, målet gjelder hver rett (som i dag) | ×0,46–3,82 | 3 | 600–600 |
| 600 kcal | E, målet gjelder hver rett | ×0,84–1,91 | 0 | 600–600 |
| 600 kcal | E, målet gjelder måltidet | ×0,84–1,91 | 0 | 599–600 |
| 800 kcal | A, målet gjelder hver rett (som i dag) | ×0,61–5,10 | 4 | 800–800 |
| 800 kcal | E, målet gjelder hver rett | ×1,12–2,55 | 3 | 800–800 |
| 800 kcal | E, målet gjelder måltidet | ×1,12–2,55 | 3 | 799–800 |

**Retter som trenger noe ved siden av (7 retter til middag)**

| Mål | Måte å regne på | Skalering av retten | Mer enn doblet eller halvert | kcal fra retten |
| --- | --- | --- | --- | --- |
| 400 kcal | A, målet gjelder hver rett (som i dag) | ×0,79–1,68 | 0 | 400–400 |
| 400 kcal | E, målet gjelder hver rett | ×0,79–1,68 | 0 | 400–400 |
| 400 kcal | E, målet gjelder måltidet | ×0,59–1,04 | 0 | 222–338 |
| 600 kcal | A, målet gjelder hver rett (som i dag) | ×1,18–2,52 | 2 | 600–600 |
| 600 kcal | E, målet gjelder hver rett | ×1,18–2,52 | 2 | 600–600 |
| 600 kcal | E, målet gjelder måltidet | ×0,88–1,56 | 0 | 334–506 |
| 800 kcal | A, målet gjelder hver rett (som i dag) | ×1,57–3,36 | 6 | 800–800 |
| 800 kcal | E, målet gjelder hver rett | ×1,57–3,36 | 6 | 800–800 |
| 800 kcal | E, målet gjelder måltidet | ×1,18–2,08 | 1 | 445–675 |

**Tilbehør og annet (8 retter til middag)**

| Mål | Måte å regne på | Skalering av retten | Mer enn doblet eller halvert | kcal fra retten |
| --- | --- | --- | --- | --- |
| 400 kcal | A, målet gjelder hver rett (som i dag) | ×1,05–36,36 | 4 | 400–400 |
| 400 kcal | E, målet gjelder hver rett | ×1,05–30,77 | 5 | 400–400 |
| 400 kcal | E, målet gjelder måltidet | ×0,67–0,67 | 0 | 9–254 |
| 600 kcal | A, målet gjelder hver rett (som i dag) | ×1,57–54,55 | 6 | 600–600 |
| 600 kcal | E, målet gjelder hver rett | ×1,57–46,15 | 7 | 600–600 |
| 600 kcal | E, målet gjelder måltidet | ×1,00–1,00 | 0 | 13–381 |
| 800 kcal | A, målet gjelder hver rett (som i dag) | ×2,10–72,73 | 8 | 800–800 |
| 800 kcal | E, målet gjelder hver rett | ×2,10–61,54 | 8 | 800–800 |
| 800 kcal | E, målet gjelder måltidet | ×1,33–1,33 | 0 | 17–508 |

## På kjøkkenet og i butikken

Mengdene er valgt av appens egen motor for praktiske mengder. «Kjøpt utover behovet» gjelder varene der vi vet pakningen eller om de
selges enkeltvis, for én rett alene.

| Modell | Personer | Linjer utenfor toleransen | Tungvinte mål | Hele retten avviker i vekt (snitt) | Kjøpt utover behovet |
| --- | --- | --- | --- | --- | --- |
| B | 1 | 10 av 312 | 23 av 312 | 1,4 % | 293 % |
| B | 2 | 5 av 312 | 12 av 312 | 2,1 % | 109 % |
| B | 4 | 2 av 312 | 1 av 312 | 1,8 % | 28 % |
| C | 1 | 8 av 312 | 8 av 312 | 1,9 % | 118 % |
| C | 2 | 4 av 312 | 3 av 312 | 2,2 % | 38 % |
| C | 4 | 1 av 312 | 3 av 312 | 2,4 % | 16 % |
| E | 1 | 12 av 312 | 22 av 312 | 1,5 % | 310 % |
| E | 2 | 4 av 312 | 12 av 312 | 1,5 % | 114 % |
| E | 4 | 4 av 312 | 2 av 312 | 1,7 % | 32 % |

## Når tallene er usikre

| Hva som er annerledes | Hvor mye | C: annet porsjonstall | Regelen i E: annet porsjonstall | Kontrollen på E: annet signal |
| --- | --- | --- | --- | --- |
| Energien i retten | ±10 % | 19 av 38 | 6 av 38 | 4 av 38 |
| Energien i retten | ±20 % | 27 av 38 | 8 av 38 | 9 av 38 |
| Energien i retten | ±30 % | 30 av 38 | 12 av 38 | 16 av 38 |
| Ferdig vekt | ±20 % | 0 av 38 | 13 av 38 | 9 av 38 |
| Alle referansene for energi og vekt | ±10 % | 20 av 38 | 7 av 38 | 8 av 38 |
| Middag: bare referansen | referanse 650 kcal | 6 av 38 | 0 av 38 | 0 av 38 |
| Middag: referansen, og grensene i samme forhold | referanse 650 kcal | 6 av 38 | 2 av 38 | 2 av 38 |
| Middag: referansen, og begge grensene 50 kcal opp | referanse 650 kcal | 6 av 38 | 4 av 38 | 5 av 38 |

## Kan regelen gjøre jobben alene?

Kontrollen gir signal på **11 av 38** retter med dagens porsjoner, og på **4 av 38** med modell E, der avviket er begrunnet.

Regelens eget forslag er likt Kunnskaps valg i **34 av 38** retter, og ligger innenfor det Kunnskap regner som
rimelig, i **38 av 38**. Samsvaret er ikke et uavhengig bevis: Kunnskap har brukt de samme grensene. Ulikt antall:

| Rett | Porsjoner i dag | Regelens forslag | Kunnskap (rimelig spenn) | Kunnskaps begrunnelse |
| --- | --- | --- | --- | --- |
| Frittata med asparges | 4 | 3 | 4 (3–4) | To egg og én brødskive, ca. 325 kcal og 180 g. Passer også til lunsj. Energien er litt lav for middag også med frukten kilden foreslår. Kilden kaller den selv en lett middag, og to egg per person er vanlig. |
| Gresk salat med vannmelon og feta | 2 | 3 | 4 (3–4) | Ca. 155 g og 315 kcal som tilbehør. Fortsatt energirik på grunn av olje og feta. |
| Guacamole | 6 | 7 | 8 (6–10) | En halv avokado, ca. 100 g og 190 kcal per person. |
| Tzatziki | 4 | 5 | 6 (4–8) | Ca. 105 g og 90 kcal per person. Uten USDA-vekten regnes agurken som 650 g. Da passer 8 porsjoner bedre enn 6. |

## Oppdiktede retter

Eksemplene er **ikke ekte oppskrifter**. De prøver tilfeller biblioteket mangler.

| Oppdiktet rett | Porsjoner | kcal | Gram ferdig | Signal | C: porsjoner | C: gram ferdig | Regelens forslag |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Klar grønnsaksbuljong med urter | 4 | 50 | 300–375 | lite energi | 1 | 1200–1500 | 4 (unntak: lite energi) |
| Stor gryte med rotgrønnsaker og bønner | 4 | 320 | 525–625 | lite energi | 2 | 1050–1250 | 4 (unntak: lite energi) |
| Langpannepizza | 2 | 1700 | 650–750 | mye energi, mye mat | 6 | 217–250 | 5 |
| 24 kjøttkaker uten tilbehør | 24 | 79 | 35–42 | lite energi, lite mat | 3 | 283–333 | 6 |
| Havregrøt | 1 | 300 | 350–420 | – | 1 | 350–420 | 1 |
| Nøtteblanding | 4 | 600 | 98–100 | mye energi | 12 | 33–33 | 7 |
| Pestosaus | 4 | 375 | 70–75 | – | 3 | 93–100 | 4 |
| Kremet pasta med bacon | 3 | 1100 | 400–467 | mye energi | 6 | 200–233 | 5 (unntak: lite mat) |
