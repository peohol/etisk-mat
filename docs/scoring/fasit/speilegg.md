# Fasit: Speilegg

Uavhengig utregnet fasit for sak [#602](https://github.com/peohol/etisk-mat/issues/602). Den brukes av
Dev i [#603](https://github.com/peohol/etisk-mat/issues/603). Regnet ut 2026-12-13 fra kildetallene,
uten å lese appens resultat. Pepper og havsalt lagt til 2026-12-26
([#649](https://github.com/peohol/etisk-mat/issues/649)). Maskinlesbare verdier: [`speilegg.json`](speilegg.json).
Metode og fellesregler: [README](README.md).

Oppskrift: [Speilegg](https://www.etiskmat.no/oppskrifter/speilegg) · manuell registrering (repo-eier) · **1 porsjon** · status `published`.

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
| Egg | 1 stk | 1 stk × 55 g (02.001: 1 stk = 55 g) | 55,00 |
| Pepper | ¼ ts (1,25 ml) | 1,25 ml × 0,60 g/ml (12.111: 1 ts = 3 g, 1 ts = 5 ml) | 0,75 |
| Havsalt | ¼ ts (1,25 ml) | 1,25 ml × 1,30 g/ml (12.026: 1 dl = 130 g) | 1,625 |
| **Sum** | | | **57,375** |

## 2. Næring

Kildeverdier per 100 g (Matvaretabellen):

| Linje | Matvare (kode) | kcal | Protein g | Fett g | Mettet g | Karbo g | Sukker g | Fiber g | Salt g |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Egg | Egg, rå (02.001) | 149 | 13,0 | 10,7 | 3,0 | 0,3 | 0,3 | 0,0 | 0,40 |
| Pepper | Pepper, sort (12.111) | 277 | 10,4 | 3,3 | 1,4 | 38,7 | 0,6 | 25,0 | 0,10 |
| Havsalt | Havsalt (12.026) | 0 | 0,0 | 0,0 | 0,0 | 0,0 | 0,0 | 0,0 | 94,00 |

Bidrag i hele oppskriften = gram / 100 × verdi per 100 g:

| Linje | Gram | kcal | Protein g | Fett g | Mettet g | Karbo g | Sukker g | Fiber g | Salt g |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Egg | 55,00 | 81,95 | 7,15 | 5,88 | 1,65 | 0,17 | 0,17 | 0,00 | 0,220 |
| Pepper | 0,75 | 2,08 | 0,08 | 0,02 | 0,01 | 0,29 | 0,00 | 0,19 | 0,001 |
| Havsalt | 1,625 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 1,528 |
| **Sum** | **57,375** | **84,03** | **7,23** | **5,91** | **1,66** | **0,46** | **0,17** | **0,19** | **1,748** |
| **Per porsjon (÷ 1)** | **57,375** | **84,028** | **7,228** | **5,910** | **1,661** | **0,455** | **0,170** | **0,188** | **1,748** |
| Vist (2 gjeldende siffer) | 57 | 84 | 7,2 | 5,9 | 1,7 | 0,46 | 0,17 | 0,19 | 1,7 |

## 3. Klimaavtrykk

| Linje | Gram | Kilde og kategori | kg CO2e per kg | kg CO2e i oppskriften |
|---|---:|---|---:|---:|
| Egg | 55,00 | P&N «Eggs» | 4,67 | 0,2569 |
| Pepper | 0,75 | ikke aktuelt (regel a76136bb) | – | – |
| Havsalt | 1,625 | ikke aktuelt (regel a76136bb) | – | – |
| **Sum** | | | | **0,2569** |
| **Per porsjon (÷ 1)** | | | | **0,2569** (vist: 0,26 kg) |
| Intensitet (sum ÷ masse med klimatall 55,00 g) | | | | 4,670 kg CO2e per kg |

## 4. Pris

Oppdatert 26.12.2026 ([#702](https://github.com/peohol/etisk-mat/issues/702)): alle linjer bruker prisrader i databasen (`ingredient_price_snapshots`, Kassalapp). Lav og høy er «typisk spenn»; en linje uten spennvare i en retning bruker hovedprisen der. Hvilke varer spennet bygger på, står i JSON-fila.

| Linje | Gram | Vare (butikk, hyllepris / pakning) | Hentet | kr per kg | kr i oppskriften | Lav | Høy |
|---|---:|---|---|---:|---:|---:|---:|
| Egg | 55,00 | Egg Frittgående 18stk S/M First Price, SPAR, 59,90 kr / (18 stk × 0,055 kg) | 26.12. | 60,51 | 3,328 | 2,512 | 5,650 |
| Pepper | 0,75 | Pepper Sort Malt 13g Pos Hindu, Meny, 7,90 kr / 0,013 kg | 26.12. | 607,69 | 0,456 | 0,213 | 0,536 |
| Havsalt | 1,625 | Havsalt Fint 1kg Confecta, Meny, 35,90 kr / 1 kg | 26.12. | 35,90 | 0,058 | 0,058 | 0,119 |
| **Sum** | 57,375 |  |  |  | **3,842** | 2,783 | 6,305 |
| **Per porsjon (÷ 1)** |  |  |  |  | **3,842** | 2,783 | 6,305 |
| Massedekning for pris | | | | | 100,0 % | | |

## Merknader til fasiten

- **Linjene er de nettstedet bruker** ([#649](https://github.com/peohol/etisk-mat/issues/649)): oppskriftsfila har bare egget, og en redaktørendring i databasen (`recipe_overrides`, 04.07.2026) legger til ¼ ts pepper og ¼ ts havsalt. Fasiten hadde bare egget til 26.12.2026.
- **Havsalt:** Matvaretabellen 12.026 har både «1 dl = 130 g» (1,30 g/ml) og «1 ts = 7 g» (1,40 g/ml). Regelen bruker dl-målet: 1,625 g. Med ts-målet ville det blitt 1,75 g.
- **Klima:** Pepper og havsalt er «ikke aktuelt» (regel a76136bb), så klimatallet er komplett.
- Oppskriften har ingen stekefett. Fasiten følger oppskriften som den står.
- **Egg:** 1 stk = 55 g er Matvaretabellens porsjonsmål for 02.001 «Egg, rå». Næringstallene gjelder spiselig del.
- **Pris:** Alle linjer har pris, fornyet 26.12.2026 (#702). Ett egg koster pakkeprisen delt på antallet, 59,90 kr ÷ 18 = 3,33 kr. Kassalapp oppgir pakningen i stykk, og 55 g er vekten uten skall, så prisen rettes ikke. Nedre spenn er 18 egg solgt etter vekt, 43,40 kr for 1,08 kg med skall hos Oda. Der regnes spiselig andel 88 % (Matvaretabellen 02.001): 55 g ÷ 0,88 × 40,1852 kr/kg = 2,51 kr (#645).

## Sammenligning med appen

Appens resultat er regnet med appens egen kode (`pipelineRecipeView`, main `b6a4cd3`, 2026-12-26) på fasitens tre linjer, etter at fasiten var ferdig.

| Størrelse per porsjon | Fasit | Appen | Vurdering |
|---|---:|---:|---|
| Energi | 84,03 kcal | 84,03 kcal | likt |
| Protein / fett / karbo | 7,228 / 5,910 / 0,455 g | 7,228 / 5,910 / 0,455 g | likt |
| Mettet / sukker / fiber / salt | 1,661 / 0,170 / 0,188 / 1,748 g | 1,661 / 0,170 / 0,188 / 1,748 g | likt |
| Klima | 0,2569 kg CO2e | 0,2569 kg CO2e, komplett | likt |
| Pris (spenn) | 3,84 kr (2,78–6,31) | ikke sammenlignet etter #702 | fasiten er regnet på nytt etter prisfornyingen; fasittesten sammenligner |
