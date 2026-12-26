# Fasit: Speilegg

Uavhengig utregnet fasit for sak [#602](https://github.com/peohol/etisk-mat/issues/602). Den brukes av
Dev i [#603](https://github.com/peohol/etisk-mat/issues/603). Regnet ut 2026-12-13 fra kildetallene,
uten å lese appens resultat. Maskinlesbare verdier: [`speilegg.json`](speilegg.json).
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
| **Sum** | | | **55,00** |

## 2. Næring

Kildeverdier per 100 g (Matvaretabellen):

| Linje | Matvare (kode) | kcal | Protein g | Fett g | Mettet g | Karbo g | Sukker g | Fiber g | Salt g |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Egg | Egg, rå (02.001) | 149 | 13,0 | 10,7 | 3,0 | 0,3 | 0,3 | 0,0 | 0,40 |

Bidrag i hele oppskriften = gram / 100 × verdi per 100 g:

| Linje | Gram | kcal | Protein g | Fett g | Mettet g | Karbo g | Sukker g | Fiber g | Salt g |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Egg | 55,00 | 81,95 | 7,15 | 5,88 | 1,65 | 0,17 | 0,17 | 0,00 | 0,220 |
| **Sum** | **55,00** | **81,95** | **7,15** | **5,88** | **1,65** | **0,17** | **0,17** | **0,00** | **0,220** |
| **Per porsjon (÷ 1)** | **55,00** | **81,950** | **7,150** | **5,885** | **1,650** | **0,165** | **0,165** | **0,000** | **0,220** |
| Vist (2 gjeldende siffer) | 55 | 82 | 7,2 | 5,9 | 1,7 | 0,17 | 0,17 | 0 | 0,22 |

## 3. Klimaavtrykk

| Linje | Gram | Kilde og kategori | kg CO2e per kg | kg CO2e i oppskriften |
|---|---:|---|---:|---:|
| Egg | 55,00 | P&N «Eggs» | 4,67 | 0,2569 |
| **Sum** | | | | **0,2569** |
| **Per porsjon (÷ 1)** | | | | **0,2569** (vist: 0,26 kg) |
| Intensitet (sum ÷ masse med klimatall 55,00 g) | | | | 4,670 kg CO2e per kg |

## 4. Pris

Oppdatert 26.12.2026 ([#623](https://github.com/peohol/etisk-mat/issues/623)): alle linjer bruker prisrader i databasen (`ingredient_price_snapshots`, Kassalapp). Lav og høy er «typisk spenn»; en linje uten spennvare i en retning bruker hovedprisen der. Hvilke varer spennet bygger på, står i JSON-fila.

| Linje | Gram | Vare (butikk, hyllepris / pakning) | Hentet | kr per kg | kr i oppskriften | Lav | Høy |
|---|---:|---|---|---:|---:|---:|---:|
| Egg | 55,00 | Egg Frittgående 18stk S/M First Price, Meny, 61,40 kr / (18 stk × 0,055 kg) | 26.12. | 62,02 | 3,411 | 3,411 | 5,650 |
| **Sum** | 55,00 | | | | **3,411** | 3,411 | 5,650 |
| **Per porsjon (÷ 1)** | | | | | **3,411** | 3,411 | 5,650 |
| Massedekning for pris | | | | | 100,0 % | | |

## Merknader til fasiten

- Oppskriften har ingen stekefett. Fasiten følger oppskriften som den står.
- **Egg:** 1 stk = 55 g er Matvaretabellens porsjonsmål for 02.001 «Egg, rå». Næringstallene gjelder spiselig del.
- **Pris (#623, 26.12.2026):** Ett egg koster pakkeprisen delt på antallet, 61,40 kr ÷ 18 = 3,41 kr. Kassalapp oppgir pakningen i stykk, så 55 g går opp i begge ledd. Nedre spenn er trolig for høyt: KIWI selger samme pakning for 39,90 kr, men den raden mangler antall i Kassalapp og faller ut.

## Sammenligning med appen

Appens resultat er regnet med appens egen kode (`pipelineRecipeView`, main `5f600bf`, 2026-12-13) etter at fasiten var ferdig.

| Størrelse per porsjon | Fasit | Appen | Vurdering |
|---|---:|---:|---|
| Masse | 55 g | 55 g | likt |
| Energi | 81,95 kcal | 81,95 kcal | likt |
| Protein / fett / karbo | 7,15 / 5,885 / 0,165 g | 7,15 / 5,885 / 0,165 g | likt |
| Mettet / sukker / fiber / salt | 1,65 / 0,165 / 0 / 0,22 g | 1,65 / 0,165 / 0 / 0,22 g | likt |
| Klima | 0,2569 kg CO2e | 0,2569 kg CO2e, komplett | likt |
| Pris (spenn) | 3,41 kr (3,41–5,65) | 3,4 kr (3,4–5,7) | stemmer (samme prisrader 26.12.2026) |
