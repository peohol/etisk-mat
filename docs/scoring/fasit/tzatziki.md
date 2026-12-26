# Fasit: Tzatziki

Uavhengig utregnet fasit for sak [#602](https://github.com/peohol/etisk-mat/issues/602). Den brukes av
Dev i [#603](https://github.com/peohol/etisk-mat/issues/603). Regnet ut 2026-12-13 fra kildetallene,
uten å lese appens resultat. Maskinlesbare verdier: [`tzatziki.json`](tzatziki.json).
Metode og fellesregler: [README](README.md).

Oppskrift: [Tzatziki](https://www.etiskmat.no/oppskrifter/tzatziki) · kilde Wikibooks «Cookbook:Tzatziki» · **4 porsjoner** · status `published`.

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
| Agurk | 2 stk (små) | 2 stk × 325 g (06.010: 1 stk = 325 g) | 650,00 |
| Salt | 1 ts (5 ml) | 5 ml × 1,30 g/ml (12.022: 1 dl = 130 g) | 6,50 |
| Pepper | ¼ ts (1,25 ml) | 1,25 ml × 0,60 g/ml (12.111: 1 ts = 3 g, 1 ts = 5 ml) | 0,75 |
| **Sum** | | | **1 118,05** |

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
| Pepper | Pepper, sort (12.111) | 277 | 10,4 | 3,3 | 1,4 | 38,7 | 0,6 | 25,0 | 0,10 |

Bidrag i hele oppskriften = gram / 100 × verdi per 100 g:

| Linje | Gram | kcal | Protein g | Fett g | Mettet g | Karbo g | Sukker g | Fiber g | Salt g |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Yoghurt naturell | 360,00 | 248,40 | 14,40 | 12,24 | 7,92 | 20,16 | 20,16 | 0,00 | 0,360 |
| Hvitløk | 12,00 | 12,72 | 0,95 | 0,07 | 0,01 | 1,96 | 0,19 | 0,24 | 0,000 |
| Dill | 1,80 | 0,86 | 0,06 | 0,02 | 0,00 | 0,09 | 0,09 | 0,04 | 0,002 |
| Olivenolje | 27,00 | 240,84 | 0,05 | 26,73 | 3,78 | 0,00 | 0,00 | 0,00 | 0,000 |
| Sitronsaft (valgfri) | 60,00 | 4,80 | 0,18 | 0,00 | 0,00 | 0,96 | 0,96 | 0,06 | 0,000 |
| Agurk | 650,00 | 58,50 | 5,20 | 0,00 | 0,00 | 8,45 | 8,45 | 2,60 | 0,000 |
| Salt | 6,50 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 6,389 |
| Pepper | 0,75 | 2,08 | 0,08 | 0,02 | 0,01 | 0,29 | 0,00 | 0,19 | 0,001 |
| **Sum** | **1 118,05** | **568,20** | **20,92** | **39,09** | **11,72** | **31,90** | **29,85** | **3,12** | **6,752** |
| **Per porsjon (÷ 4)** | **279,51** | **142,050** | **5,231** | **9,772** | **2,931** | **7,976** | **7,464** | **0,781** | **1,688** |
| Vist (2 gjeldende siffer) | 280 | 140 | 5,2 | 9,8 | 2,9 | 8,0 | 7,5 | 0,78 | 1,7 |

## 3. Klimaavtrykk

| Linje | Gram | Kilde og kategori | kg CO2e per kg | kg CO2e i oppskriften |
|---|---:|---|---:|---:|
| Yoghurt naturell | 360,00 | P&N «Milk» | 3,15 | 1,1340 |
| Hvitløk | 12,00 | P&N «Onions & Leeks» | 0,50 | 0,0060 |
| Dill | 1,80 | P&N «Other Vegetables» (stedfortreder, se merknader) | 0,53 | 0,0010 |
| Olivenolje | 27,00 | P&N «Olive Oil» | 5,42 | 0,1463 |
| Sitronsaft (valgfri) | 60,00 | P&N «Citrus Fruit» | 0,39 | 0,0234 |
| Agurk | 650,00 | P&N «Other Vegetables» | 0,53 | 0,3445 |
| Salt | 6,50 | ikke aktuelt (se merknader) | – | – |
| Pepper | 0,75 | ikke aktuelt (se merknader) | – | – |
| **Sum** | | | | **1,6552** |
| **Per porsjon (÷ 4)** | | | | **0,4138** (vist: 0,41 kg) |
| Intensitet (sum ÷ masse med klimatall 1 110,80 g) | | | | 1,490 kg CO2e per kg |

## 4. Pris

| Linje | Gram | Vare i Kassalapp-snapshot (butikk, hyllepris / pakning) | kr per kg | kr i oppskriften |
|---|---:|---|---:|---:|
| Yoghurt naturell | 360,00 | **mangler pris** | – | – |
| Hvitløk | 12,00 | Hvitløk Norsk 2pk 75g, Meny, 16,90 kr / 75 g | 225,33 | 2,704 |
| Dill | 1,80 | Dill 40g pakke, Meny, 39,90 kr / 40 g | 997,50 | 1,795 |
| Olivenolje | 27,00 | Olivenolje 1l First Price, KIWI, 64,90 kr / 1 l ÷ 0,90 kg/l | 72,11 | 1,947 |
| Sitronsaft (valgfri) | 60,00 | Sitronsaft 115ml Sicilia, KIWI, 19,40 kr / 0,115 l ÷ 1,00 kg/l | 168,70 | 10,122 |
| Agurk | 650,00 | **mangler pris** | – | – |
| Salt | 6,50 | Salt Fint m/Jod 1kg Jozo, KIWI, 7,90 kr / 1 kg | 7,90 | 0,051 |
| Pepper | 0,75 | Pepper Sort Malt 13g Pos Hindu, KIWI, 5,90 kr / 13 g | 453,85 | 0,340 |
| **Sum (linjer med pris)** | 108,05 | | | **16,960** |
| **Per porsjon (÷ 4)** | | | | **4,240** |
| Massedekning for pris | | | | 9,7 % |

## Merknader til fasiten

- **Sitronsaft er valgfri**, men telles med. Valgfrie linjer med mengde skåres som andre linjer (ADR 0171).
- **«2 små agurker»:** Matvaretabellen har bare én standardvekt for agurk (1 stk = 325 g), ikke «liten». Fasiten bruker 2 × 325 g = 650 g. «Små» er dermed ikke tallfestet, så agurkmassen er sannsynligvis noe for høy. Det påvirker næring per porsjon lite, siden agurk er energifattig, men påvirker klima og (når den finnes) pris.
- **Salt:** Matvaretabellen 12.022 har både «1 dl = 130 g» (1,30 g/ml) og «1 ts = 7 g» (1,40 g/ml). Regelen bruker dl-målet: 6,5 g. Med ts-målet ville det blitt 7 g. Forskjellen er mindre enn usikkerheten.
- Halvparten av saltet brukes til å trekke vann ut av agurken og helles delvis av. Fasiten teller hele mengden, slik oppskriften er skrevet.
- **Klima:** Salt og pepper er «ikke aktuelt» (redaksjonens regel a76136bb). Dill (1,8 g) bruker P&N «Other Vegetables» som stedfortreder etter regel 2ee2b97e om ferske urter. Klimabeviset ligger i databasen (lagt inn 09.12.2026) og er eksportert til [`grunnlag/klimabevis.json`](grunnlag/klimabevis.json). Klima er dermed fullstendig. Rettet 26.12.2026 ([#635](https://github.com/peohol/etisk-mat/issues/635)); før sa fasiten at dill manglet klimatall.
- **Pris:** Yoghurt og agurk mangler pris, så prisen er bare en delsum av 9,7 % av massen. Det reelle beløpet per porsjon er ukjent. Kontrollert 14.12.2026 ([#623](https://github.com/peohol/etisk-mat/issues/623)): databasen har eldre redaktørpriser for begge (`ingredient_admin_evidence`, 49,8 og 74,75 kr/kg, juli 2026). Oppskriftsskåringen bruker dem ikke, men hull-oversikten teller dem som dekket, så agentene kan verken fylle eller oppdatere prisen ([#628](https://github.com/peohol/etisk-mat/issues/628)). Forslag når hullet kan fylles: «Yoghurt Naturell 500g Tine» og «Agurk Norge, 1 stk». Fasiten bruker den gjeldende DB-prisen for dill («Dill 40g pakke», Meny, 39,90 kr, 2026-12-10). Snapshotet har også en potteplante («Dill 6,5cm Potte», 22,90 kr / 200 g = 114,50 kr/kg), men potteplantens vekt omfatter jord og potte og er ikke representativ.

## Sammenligning med appen

Appens resultat er regnet med appens egen kode (`pipelineRecipeView`, main `5f600bf`, 2026-12-13) etter at fasiten var ferdig.

| Størrelse per porsjon | Fasit | Appen | Vurdering |
|---|---:|---:|---|
| Masse | 279,5 g | 279,5 g | likt |
| Energi | 142,05 kcal | 142,05 kcal | likt |
| Protein / fett / karbo | 5,231 / 9,772 / 7,976 g | 5,231 / 9,772 / 7,976 g | likt |
| Mettet / sukker / fiber / salt | 2,931 / 7,464 / 0,781 / 1,688 g | 2,931 / 7,464 / 0,781 / 1,688 g | likt |
| Klima | 0,4136 kg CO2e | 0,4136 kg CO2e, merket «minstemål» | likt tall. Merknaden er formelt riktig (dill mangler), se [#620](https://github.com/peohol/etisk-mat/issues/620) |
| Pris | **mangler** (delsum 4,24 kr for 9,7 % av massen) | 3,8 kr (2,9–5,5), merket «minstemål» | **avvik:** appen viser et beløp når 90 % av massen mangler pris ([#621](https://github.com/peohol/etisk-mat/issues/621)). Manglende priser: [#623](https://github.com/peohol/etisk-mat/issues/623) |

Oppdatert 26.12.2026: med klimabeviset for dill (#635) er klima 0,4138 kg CO2e per porsjon og fullstendig, både i fasiten og i appen. Klimaraden i tabellen over viser status 13.12.2026.

Oppdatert 14.12.2026: #621 er rettet (ADR 20261214-0rc7). Appen viser nå «Mangler pris for yoghurt naturell og agurk» i stedet for et beløp.

Prisdelsummen avviker fordi appens standardsti (uten database) bruker potteplante-dillen (114,50 kr/kg). Live-appen legger DB-prisen foran og får samme dill som fasiten. Fasiten mener at pris per porsjon skal vises som «mangler» til yoghurt og agurk har pris.
