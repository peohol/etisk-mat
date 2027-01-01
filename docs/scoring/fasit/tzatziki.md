# Fasit: Tzatziki

Uavhengig utregnet fasit for sak [#602](https://github.com/peohol/etisk-mat/issues/602). Den brukes av
Dev i [#603](https://github.com/peohol/etisk-mat/issues/603). Regnet ut 2026-12-13 fra kildetallene,
uten å lese appens resultat. Maskinlesbare verdier: [`tzatziki.json`](tzatziki.json).
Metode og fellesregler: [README](README.md).

Oppskrift: [Tzatziki](https://www.etiskmat.no/oppskrifter/tzatziki) · kilde Wikibooks «Cookbook:Tzatziki» · **6 porsjoner** · status `published`.

Kilder (samme som appen bruker, lest direkte fra råfilene i repoet):

- **Næring, tetthet og standardvekt:** Matvaretabellen, kuratert snapshot
  `packages/matvaretabellen/src/fixtures/matvaretabellen-test-snapshot.json` (hentet fra
  `matvaretabellen.no/api/nb/foods.json`, radene datert 2026-06-21). Tetthet er porsjonsmålet
  «1 dl = X g» (X/100 g/ml), ellers skjemålet (1 ts = 5 ml, 1 ss = 15 ml). Standardvekt er porsjonsmålet «stk» eller «fedd».
- **Klima:** Poore & Nemecek (2018), `sources/poore-nemecek-2018-dataset-s2-results.xls`, ark
  «Results - Retail Weight», kolonnen «Mean» under «GHG Emissions (kg CO2eq/FU, IPCC 2013 incl. CC
  feedbacks)». For varer uten P&N-kategori: AGRIBALYSE 3.2, ark «Synthese», kolonnen
  «Changement climatique» (`sources/agribalyse/AGRIBALYSE3.2_Tableur produits alimentaires_PublieAOUT25.xlsx`).
  Kategorivalget følger de vedtatte mappingene i `packages/impact`.
- **Pris:** Kassalapp-snapshot `packages/public-data/src/kassalapp/fixtures/kassalapp-price-selection.json`
  og gjeldende prisrader i databasen (`ingredient_price_snapshots`). kr/kg = hyllepris ÷ pakningsvekt;
  for varer solgt per volum: (pris ÷ liter) ÷ tetthet.

## 1. Mengde → gram

| Linje | Mengde i oppskriften | Omregning (kilde) | Gram |
|---|---|---|---:|
| Yoghurt naturell | 360 ml | 360 ml × 1,00 g/ml (01.011: 1 dl = 100 g) | 360,00 |
| Hvitløk | 4 fedd | 4 fedd × 3 g (06.038: 1 fedd = 3 g) | 12,00 |
| Dill | 1 ss (15 ml) | 15 ml × 0,12 g/ml (06.120: 1 dl = 12 g) | 1,80 |
| Olivenolje | 2 ss (30 ml) | 30 ml × 0,90 g/ml (08.019: 1 dl = 90 g) | 27,00 |
| Sitronsaft (valgfri) | 4 ss (60 ml) | 60 ml × 1,00 g/ml (06.729: 1 dl = 100 g) | 60,00 |
| Agurk | 2 stk (små) | 2 stk × 158 g (USDA 169225: 1 small = 158 g) | 316,00 |
| Salt | 1 ts (5 ml) | 5 ml × 1,30 g/ml (12.022: 1 dl = 130 g) | 6,50 |
| Pepper (valgfri) | ¼ ts (1,25 ml) | 1,25 ml × 0,60 g/ml (12.111: 1 ts = 3 g, 1 ts = 5 ml) | 0,75 |
| **Sum** | | | **784,05** |

## 2. Næring

Kildeverdier per 100 g (Matvaretabellen):

| Linje | Matvare (kode) | kcal | Protein g | Fett g | Mettet g | Karbo g | Sukker g | Fiber g | Salt g |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Yoghurt naturell | Yoghurt, naturell (01.011) | 69 | 4,0 | 3,4 | 2,2 | 5,6 | 5,6 | 0,0 | 0,10 |
| Hvitløk | Hvitløk, rå (06.038) | 106 | 7,9 | 0,6 | 0,1 | 16,3 | 1,6 | 2,0 | 0,00 |
| Dill | Dill, rå (06.120) | 48 | 3,5 | 1,1 | 0,1 | 4,9 | 4,9 | 2,0 | 0,10 |
| Olivenolje | Olivenolje (08.019) | 892 | 0,2 | 99,0 | 14,0 | 0,0 | 0,0 | 0,0 | 0,00 |
| Sitronsaft (valgfri) | Sitronsaft, flaske (06.729) | 8 | 0,3 | 0,0 | 0,0 | 1,6 | 1,6 | 0,1 | 0,00 |
| Agurk | Agurk, norsk, rå (06.010) | 9 | 0,8 | 0,0 | 0,0 | 1,3 | 1,3 | 0,4 | 0,00 |
| Salt | Salt, bordsalt (12.022) | 0 | 0,0 | 0,0 | 0,0 | 0,0 | 0,0 | 0,0 | 98,30 |
| Pepper (valgfri) | Pepper, sort (12.111) | 277 | 10,4 | 3,3 | 1,4 | 38,7 | 0,6 | 25,0 | 0,10 |

Bidrag i hele oppskriften = gram / 100 × verdi per 100 g:

| Linje | Gram | kcal | Protein g | Fett g | Mettet g | Karbo g | Sukker g | Fiber g | Salt g |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Yoghurt naturell | 360,00 | 248,40 | 14,40 | 12,24 | 7,92 | 20,16 | 20,16 | 0,00 | 0,360 |
| Hvitløk | 12,00 | 12,72 | 0,95 | 0,07 | 0,01 | 1,96 | 0,19 | 0,24 | 0,000 |
| Dill | 1,80 | 0,86 | 0,06 | 0,02 | 0,00 | 0,09 | 0,09 | 0,04 | 0,002 |
| Olivenolje | 27,00 | 240,84 | 0,05 | 26,73 | 3,78 | 0,00 | 0,00 | 0,00 | 0,000 |
| Sitronsaft (valgfri) | 60,00 | 4,80 | 0,18 | 0,00 | 0,00 | 0,96 | 0,96 | 0,06 | 0,000 |
| Agurk | 316,00 | 28,44 | 2,53 | 0,00 | 0,00 | 4,11 | 4,11 | 1,26 | 0,000 |
| Salt | 6,50 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 6,389 |
| Pepper (valgfri) | 0,75 | 2,08 | 0,08 | 0,02 | 0,01 | 0,29 | 0,00 | 0,19 | 0,001 |
| **Sum** | **784,05** | **538,14** | **18,25** | **39,09** | **11,72** | **27,56** | **25,51** | **1,79** | **6,752** |
| **Per porsjon (÷ 6)** | **130,67** | **89,690** | **3,042** | **6,514** | **1,954** | **4,594** | **4,252** | **0,298** | **1,125** |
| Vist (2 gjeldende siffer) | 130 | 90 | 3,0 | 6,5 | 2,0 | 4,6 | 4,3 | 0,30 | 1,1 |

## 3. Klimaavtrykk

| Linje | Gram | Kilde og kategori | kg CO2e per kg | kg CO2e i oppskriften |
|---|---:|---|---:|---:|
| Yoghurt naturell | 360,00 | P&N «Milk» | 3,15 | 1,1340 |
| Hvitløk | 12,00 | P&N «Onions & Leeks» | 0,50 | 0,0060 |
| Dill | 1,80 | P&N «Other Vegetables» (stedfortreder for ferske urter) | 0,53 | 0,0010 |
| Olivenolje | 27,00 | P&N «Olive Oil» | 5,42 | 0,1463 |
| Sitronsaft (valgfri) | 60,00 | P&N «Citrus Fruit» | 0,39 | 0,0234 |
| Agurk | 316,00 | P&N «Other Vegetables» | 0,53 | 0,1675 |
| Salt | 6,50 | ikke aktuelt / dokumentert hull (se merknader) | – | – |
| Pepper (valgfri) | 0,75 | ikke aktuelt / dokumentert hull (se merknader) | – | – |
| **Sum** | | | | **1,4782** |
| **Per porsjon (÷ 6)** | | | | **0,2464** (vist: 0,25 kg) |
| Intensitet (sum ÷ masse med klimatall 776,80 g) | | | | 1,903 kg CO2e per kg |

## 4. Pris

Oppdatert 26.12.2026 ([#702](https://github.com/peohol/etisk-mat/issues/702)): alle linjer bruker prisrader i databasen (`ingredient_price_snapshots`, Kassalapp). Lav og høy er «typisk spenn»; en linje uten spennvare i en retning bruker hovedprisen der. Hvilke varer spennet bygger på, står i JSON-fila.

Spiselig andel ([#645](https://github.com/peohol/etisk-mat/issues/645)): mengdene er spiselig vekt, mens en hel vare også veier skall, skrell og stilk. For hele varer er kr = gram ÷ spiselig andel × kr per kg. Andelene er Matvaretabellens «Spiselig del»: hvitløk 79 % (06.038) og dill 90 % (06.120). At hvitløk og dill selges hele, er vurdert, ikke oppgitt av kilden. Agurken selges per stykk, så pakkevekten er standardvekten 325 g. Den er spiselig vekt, og prisen rettes derfor ikke. «–» betyr ingen korreksjon.

| Linje | Gram | Vare (butikk, hyllepris / pakning) | Hentet | kr per kg | Spiselig andel | kr i oppskriften | Lav | Høy |
|---|---:|---|---|---:|---:|---:|---:|---:|
| Yoghurt naturell | 360,00 | Yoghurt Naturell 500g Tine, Meny, 23,90 kr / 0,5 kg | 26.12. | 47,80 | – | 17,208 | 14,358 | 17,208 |
| Hvitløk | 12,00 | Hvitløk 100g pakke, SPAR, 14,90 kr / 0,1 kg | 26.12. | 149,00 | 79 % | 2,263 | 2,263 | 4,030 |
| Dill | 1,80 | Dill 40g pakke, SPAR, 34,90 kr / 0,04 kg | 26.12. | 872,50 | 90 % | 1,745 | 1,745 | 1,745 |
| Olivenolje | 27,00 | Olivenolje 1l First Price, Meny, 89,90 kr / (1 l × 0,90 kg/l) | 26.12. | 99,89 | – | 2,697 | 2,697 | 5,994 |
| Sitronsaft (valgfri) | 60,00 | Sitronsaft 115ml Sicilia, Meny, 25,90 kr / (0,115 l × 1,00 kg/l) | 26.12. | 225,22 | – | 13,513 | 5,988 | 13,513 |
| Agurk | 316,00 | Agurk Norge, 1 stk, Oda, 34,90 kr / (1 stk × 0,325 kg) | 26.12. | 107,38 | – | 33,934 | 33,934 | 33,934 |
| Salt | 6,50 | HUSHOLDNINGSSALT M/jod 1 kg, Bunnpris, 16,90 kr / 1 kg | 26.12. | 16,90 | – | 0,110 | 0,110 | 0,216 |
| Pepper (valgfri) | 0,75 | Pepper Sort Malt 13g Pos Hindu, Meny, 7,90 kr / 0,013 kg | 26.12. | 607,69 | – | 0,456 | 0,213 | 0,536 |
| **Sum** | 784,05 |  |  |  |  | **71,925** | 61,308 | 77,176 |
| **Per porsjon (÷ 6)** |  |  |  |  |  | **11,988** | 10,218 | 12,863 |
| Massedekning for pris | | | | | | 100,0 % | | |

## Merknader til fasiten

- **Sitronsaft og pepper er valgfrie**, men telles med. Valgfrie linjer med mengde skåres som andre linjer (ADR 0171).
- **«2 små agurker»:** Matvaretabellen har bare én standardvekt for agurk (1 stk = 325 g), ikke «liten». Fasiten bruker USDAs vekt av en liten agurk, 158 g (rettet 31.12.2026, [ADR 20261231-d6v7](../../adr/20261231-d6v7-usda-som-reserve-for-vekt.md)). Den gjelder skrelt agurk, for USDA har ingen liten agurk med skall, så vekten er heller lav enn høy.
- **Salt:** Matvaretabellen 12.022 har både «1 dl = 130 g» (1,30 g/ml) og «1 ts = 7 g» (1,40 g/ml). Regelen bruker dl-målet: 6,5 g. Med ts-målet ville det blitt 7 g. Forskjellen er mindre enn usikkerheten.
- Halvparten av saltet brukes til å trekke vann ut av agurken og helles delvis av. Fasiten teller hele mengden, slik oppskriften er skrevet.
- **Klima:** Salt og pepper er «ikke aktuelt» (redaksjonens regel a76136bb). Dill får tallet for «Other Vegetables» som stedfortreder (avgjort regel 2ee2b97e), så klimatallet er komplett. Klimabeviset ligger i databasen og er eksportert til [`grunnlag/klimabevis.json`](grunnlag/klimabevis.json), så fasittesten ser det ([#635](https://github.com/peohol/etisk-mat/issues/635)).
- **Pris:** Alle linjer har pris, fornyet 26.12.2026 (#702). Agurk er den største kostnaden: 316 g × 107,38 kr/kg = 33,93 kr. Bare Oda har fersk pris på agurk. Agurken selges per stykk, så pakkevekten er standardvekten 325 g. Den er spiselig vekt, og prisen rettes derfor ikke. Hvitløk og dill selges hele, så prisen er regnet per spiselig kilo (#645).

## Sammenligning med appen

Sammenligningen er fra da oppskriften ble regnet med 4 porsjoner. Fra 01.01.2027 er det 6
([ADR 20270101-h4x4](../../adr/20270101-h4x4-standardporsjoner-ved-siden-av-kildens-antall.md)).

Appens resultat er regnet med appens egen kode (`pipelineRecipeView`, main `5f600bf`, 2026-12-13) etter at fasiten var ferdig. Tabellen gjelder fasiten før agurkvekten ble rettet 31.12.2026; fasittesten sammenligner tallene som gjelder nå.

| Størrelse per porsjon | Fasit | Appen | Vurdering |
|---|---:|---:|---|
| Masse | 279,5 g | 279,5 g | likt |
| Energi | 142,05 kcal | 142,05 kcal | likt |
| Protein / fett / karbo | 5,231 / 9,772 / 7,976 g | 5,231 / 9,772 / 7,976 g | likt |
| Mettet / sukker / fiber / salt | 2,931 / 7,464 / 0,781 / 1,688 g | 2,931 / 7,464 / 0,781 / 1,688 g | likt |
| Klima | 0,4138 kg CO2e, komplett | 0,4138 kg CO2e, komplett | likt etter at testen fikk klimabeviset for dill ([#635](https://github.com/peohol/etisk-mat/issues/635)) |
| Pris (spenn) | 26,95 kr (24,29–28,26) | ikke sammenlignet etter #702 | fasiten er regnet på nytt etter prisfornyingen; fasittesten sammenligner |
