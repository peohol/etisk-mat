# Fasit: Gresk salat med vannmelon og feta

Uavhengig utregnet fasit for sak [#602](https://github.com/peohol/etisk-mat/issues/602). Den brukes av
Dev i [#603](https://github.com/peohol/etisk-mat/issues/603). Regnet ut 2026-12-13 fra kildetallene,
uten å lese appens resultat. Maskinlesbare verdier: [`gresk-salat-med-vannmelon-og-feta.json`](gresk-salat-med-vannmelon-og-feta.json).
Metode og fellesregler: [README](README.md).

Oppskrift: [Gresk salat med vannmelon og feta](https://www.etiskmat.no/oppskrifter/gresk-salat-med-vannmelon-og-feta) · manuell registrering (repo-eier) · **2 porsjoner** · status `published`.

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
| Vannmelon | 200 g | 200 g (oppgitt i gram) | 200,00 |
| Feta | 200 g | 200 g (oppgitt i gram) | 200,00 |
| Rødløk | ½ stk | 0,5 stk × 160 g (lån fra løk 06.042: 1 stk = 160 g) | 80,00 |
| Olivenolje | 75 ml | 75 ml × 0,90 g/ml (08.019: 1 dl = 90 g) | 67,50 |
| Balsamicoeddik | 75 ml | 75 ml × 1,00 g/ml (10.129: 1 dl = 100 g) | 75,00 |
| Havsalt | ½ ts (2,5 ml) | 2,5 ml × 1,30 g/ml (12.026: 1 dl = 130 g) | 3,25 |
| Pepper | ½ ts (2,5 ml) | 2,5 ml × 0,60 g/ml (12.111: 1 ts = 3 g) | 1,50 |
| **Sum** | | | **627,25** |

## 2. Næring

Kildeverdier per 100 g (Matvaretabellen):

| Linje | Matvare (kode) | kcal | Protein g | Fett g | Mettet g | Karbo g | Sukker g | Fiber g | Salt g |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Vannmelon | Vannmelon, rå (06.543) | 36 | 0,8 | 0,1 | 0,0 | 7,6 | 7,6 | 0,5 | 0,00 |
| Feta | Feta, ost med geitmelk (01.188) | 260 | 18,1 | 20,8 | 13,3 | 0,2 | 0,2 | 0,0 | 2,70 |
| Rødløk | Løk, gul, norsk, rå (06.042) | 30 | 1,0 | 0,0 | 0,0 | 4,4 | 4,4 | 4,0 | 0,00 |
| Olivenolje | Olivenolje (08.019) | 892 | 0,2 | 99,0 | 14,0 | 0,0 | 0,0 | 0,0 | 0,00 |
| Balsamicoeddik | Balsamicoeddik (10.129) | 62 | 0,5 | 0,0 | 0,0 | 15,0 | 15,0 | 0,0 | 0,10 |
| Havsalt | Havsalt (12.026) | 0 | 0,0 | 0,0 | 0,0 | 0,0 | 0,0 | 0,0 | 94,00 |
| Pepper | Pepper, sort (12.111) | 277 | 10,4 | 3,3 | 1,4 | 38,7 | 0,6 | 25,0 | 0,10 |

Bidrag i hele oppskriften = gram / 100 × verdi per 100 g:

| Linje | Gram | kcal | Protein g | Fett g | Mettet g | Karbo g | Sukker g | Fiber g | Salt g |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Vannmelon | 200,00 | 72,00 | 1,60 | 0,20 | 0,00 | 15,20 | 15,20 | 1,00 | 0,000 |
| Feta | 200,00 | 520,00 | 36,20 | 41,60 | 26,60 | 0,40 | 0,40 | 0,00 | 5,400 |
| Rødløk | 80,00 | 24,00 | 0,80 | 0,00 | 0,00 | 3,52 | 3,52 | 3,20 | 0,000 |
| Olivenolje | 67,50 | 602,10 | 0,14 | 66,83 | 9,45 | 0,00 | 0,00 | 0,00 | 0,000 |
| Balsamicoeddik | 75,00 | 46,50 | 0,38 | 0,00 | 0,00 | 11,25 | 11,25 | 0,00 | 0,075 |
| Havsalt | 3,25 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 0,00 | 3,055 |
| Pepper | 1,50 | 4,16 | 0,16 | 0,05 | 0,02 | 0,58 | 0,01 | 0,38 | 0,002 |
| **Sum** | **627,25** | **1 268,75** | **39,27** | **108,67** | **36,07** | **30,95** | **30,38** | **4,58** | **8,532** |
| **Per porsjon (÷ 2)** | **313,62** | **634,377** | **19,633** | **54,337** | **18,036** | **15,475** | **15,190** | **2,288** | **4,266** |
| Vist (2 gjeldende siffer) | 310 | 630 | 20 | 54 | 18 | 15 | 15 | 2,3 | 4,3 |

## 3. Klimaavtrykk

| Linje | Gram | Kilde og kategori | kg CO2e per kg | kg CO2e i oppskriften |
|---|---:|---|---:|---:|
| Vannmelon | 200,00 | P&N «Other Fruit» | 1,05 | 0,2100 |
| Feta | 200,00 | P&N «Cheese» | 23,88 | 4,7760 |
| Rødløk | 80,00 | P&N «Onions & Leeks» | 0,50 | 0,0400 |
| Olivenolje | 67,50 | P&N «Olive Oil» | 5,42 | 0,3659 |
| Balsamicoeddik | 75,00 | AGRIBALYSE «Vinaigre balsamique (11091)» | 0,96 | 0,0720 |
| Havsalt | 3,25 | ikke aktuelt / dokumentert hull (se merknader) | – | – |
| Pepper | 1,50 | ikke aktuelt / dokumentert hull (se merknader) | – | – |
| **Sum** | | | | **5,4638** |
| **Per porsjon (÷ 2)** | | | | **2,7319** (vist: 2,7 kg) |
| Intensitet (sum ÷ masse med klimatall 622,50 g) | | | | 8,777 kg CO2e per kg |

## 4. Pris

Oppdatert 26.12.2026 ([#623](https://github.com/peohol/etisk-mat/issues/623)): alle linjer bruker prisrader i databasen (`ingredient_price_snapshots`, Kassalapp). Lav og høy er «typisk spenn»; en linje uten spennvare i en retning bruker hovedprisen der. Hvilke varer spennet bygger på, står i JSON-fila.

Spiselig andel ([#645](https://github.com/peohol/etisk-mat/issues/645)): mengdene er spiselig vekt, mens en hel vare også veier skall, skrell og stilk. For hele varer er kr = gram ÷ spiselig andel × kr per kg. Andelene er Matvaretabellens «Spiselig del»: vannmelon 46 % (06.543) og rødløk 93 % (lånt fra løk, 06.042). At vannmelonen i øvre spenn (kvart, ca. 1 kg) selges med skall, er vurdert, ikke oppgitt av kilden. «–» betyr ingen korreksjon.

| Linje | Gram | Vare (butikk, hyllepris / pakning) | Hentet | kr per kg | Spiselig andel | kr i oppskriften | Lav | Høy |
|---|---:|---|---|---:|---:|---:|---:|---:|
| Vannmelon | 200,00 | Vannmelon hel Rød (ca. 4 kg), SPAR, 99,60 kr / 4 kg | 26.12. | 24,90 | 46 % | 10,826 | 10,826 | 15,174 |
| Feta | 200,00 | Fetaost Gresk 200g Kolios, Meny, 74,90 kr / 0,2 kg | 14.12. | 374,50 | – | 74,900 | 49,900 | 79,867 |
| Rødløk | 80,00 | Rødløk 1kg First Price, Meny, 34,90 kr / 1 kg | 26.12. | 34,90 | 93 % | 3,002 | 1,712 | 5,677 |
| Olivenolje | 67,50 | Olivenolje 1l First Price, Meny, 89,90 kr / (1 l × 0,90 kg/l) | 26.12. | 99,89 | – | 6,742 | 6,742 | 14,985 |
| Balsamicoeddik | 75,00 | Balsamico Eddik 250 ml Il Torrione, Bunnpris, 56,90 kr / (0,25 l × 1,00 kg/l) | 14.12. | 227,60 | – | 17,070 | 14,250 | 17,070 |
| Havsalt | 3,25 | Havsalt Fint 1kg Confecta, SPAR, 32,50 kr / 1 kg | 26.12. | 32,50 | – | 0,106 | 0,106 | 0,199 |
| Pepper | 1,50 | Pepper Sort Malt 13g Pos Hindu, SPAR, 7,90 kr / 0,013 kg | 26.12. | 607,69 | – | 0,912 | 0,818 | 1,040 |
| **Sum** | 627,25 | | | | | **113,558** | 84,354 | 134,012 |
| **Per porsjon (÷ 2)** | | | | | | **56,779** | 42,177 | 67,006 |
| Massedekning for pris | | | | | | 100,0 % | | |

## Merknader til fasiten

- **Rødløk** har ingen egen rad i snapshotet og låner næring og standardvekt fra gul løk (06.042, 1 stk = 160 g), etter vedtatt datalån (ADR 0130). Prisen er en egen rødløkpris. Matvaretabellens egen rad heter i dag «Løk, gul/rød, norsk, rå», så lånet er faglig dekkende.
- **Feta:** Matvaretabellen 01.188 er «Feta, ost med geitmelk». Klima bruker P&N «Cheese» (globalt ostesnitt, vedtatt mapping, ADR 0159).
- **Balsamicoeddik, klima:** AGRIBALYSE 3.2 har en egen rad, «Vinaigre balsamique» (kode 11091, 0,96 kg CO2e/kg). Fasiten bruker den. Appen brukte eplecidereddik som proxy til #622 ble rettet 14.12.2026; nå bruker den samme rad.
- **Klima:** Havsalt og pepper er «ikke aktuelt» (regel a76136bb). Klimatallet er derfor komplett.
- **Pris (#623, 26.12.2026):** Feta er en vanlig dagligvarefeta (Kolios 200 g) og balsamico en vanlig balsamico (Il Torrione 250 ml), begge fra 14.12.2026 og godkjent i uavhengig kontroll. Rødløk har egen pris med spenn 19,9–66 kr/kg. Vannmelon, olivenolje, havsalt og pepper har fått nye prisrader i stedet for sommerprisene i snapshotet. Vannmelon og rødløk selges hele, så prisen er regnet per spiselig kilo (#645). Feta er den største kostnaden.

## Sammenligning med appen

Appens resultat er regnet med appens egen kode (`pipelineRecipeView`, main `5f600bf`, 2026-12-13) etter at fasiten var ferdig.

| Størrelse per porsjon | Fasit | Appen | Vurdering |
|---|---:|---:|---|
| Masse | 313,6 g | 313,6 g | likt |
| Energi | 634,38 kcal | 634,38 kcal | likt |
| Protein / fett / karbo | 19,633 / 54,337 / 15,475 g | 19,633 / 54,337 / 15,475 g | likt |
| Mettet / sukker / fiber / salt | 18,036 / 15,190 / 2,288 / 4,266 g | 18,036 / 15,190 / 2,288 / 4,266 g | likt |
| Klima | 2,7319 kg CO2e, komplett | 2,7275 kg CO2e, merket «minstemål» | **to avvik:** (1) appen bruker eplecidereddik (0,841) for balsamico, −0,0045 kg per porsjon ([#622](https://github.com/peohol/etisk-mat/issues/622)), mindre enn usikkerheten; (2) «minstemål» selv om bare «ikke aktuelt»-linjer mangler ([#620](https://github.com/peohol/etisk-mat/issues/620)) |
| Pris (spenn) | 56,78 kr (42,18–67,01) | ikke sammenlignet etter #645 | fasiten er regnet på nytt med spiselig andel 26.12.2026; fasittesten sammenligner |

Fasiten mener at klima skal være 2,7 kg CO2e per porsjon **uten** minstemål-merknad.

Oppdatert 14.12.2026: begge klimaavvikene er rettet (#620, #622; ADR 20261214-0rc7), og appen regner nå som fasiten.
