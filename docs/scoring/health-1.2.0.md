# Health-formel `health@1.2.0` (ingrediens- og oppskriftsnivå)

> **⚠️ ERSTATTET (historikk):** den AKTIVE helseskåren er nå `health@1.2.1`, som beholder HELE
> strukturen under, men kalibrerer terskelkonstantene mot kildebelagte referanser. Se
> [health-1.2.1.md](health-1.2.1.md) og ADR 0101. Dette dokumentet beskriver strukturen (uendret) og
> de OPPRINNELIGE, foreløpige tersklene; det beholdes som historikk.
>
> **Status (struktur):** IMPLEMENTERT og AKTIV i appen (`@etisk-mat/scoring` `healthScoreV2`/
> `recipeHealthScoreV2`; vist for ingredienser og oppskrifter, og etikk re-baseres på den). Utvider
> den re-skopede `health@1.1.0` (ADR 0096) til en bredere, men fortsatt **rent komposisjonsbasert**
> nutrient-profiling-modell. Se ADR 0100. `health@1.0.0`/`1.1.0` beholdes UENDRET som egne versjoner;
> `health@1.1.0` er **fallback** for ingredienser med kun grunnleggende makroer (se nederst).
>
> **Dette er en heuristisk nutrient profiling-modell, IKKE en validert medisinsk helsevurdering.**
> Alle terskler er foreløpige og kalibrerbare. Ingen helsepåstand uten kildebelagt `EvidenceItem`.
>
> **Datagrunnlag (ADR 0100):** Matvaretabellen-korpuset er beriket med tilsatt sukker (`Sukker`) og 13
> mikronæringsstoffer (Fe, Zn, Ca, Mg, K, folat, B12, D, C, E, A (RAE), jod, selen) der kilden har dem,
> så modellen kjører på reelle verdier – ikke proxy – for disse ingrediensene.

## Hva modellen vurderer (og ikke vurderer)

Modellen vurderer KUN næringssammensetning fra godkjente nutrition-kilder (primært Matvaretabellen),
med NNR 2023 / Helsedirektoratet som metodisk grunnlag der det finnes støtte. Den vurderer **bevisst
ikke** (og trekker derfor **ikke** ned confidence for):

- matrise/prosessering (NOVA o.l.)
- biotilgjengelighet/interaksjoner
- epidemiologiske matgruppeutfall

Disse er holdt utenfor med samme begrunnelse som i 1.1.0 (ADR 0096): de mangler egnet kilde for alle
oppskrifter likt, og å la dem telle i nevneren ville blåst opp usikkerheten uten å skille oppskrifter.

## Delskårer og vekter

| Delskår | Vekt | Datagrunnlag (per 100 g / per 100 kcal / per porsjon) |
| --- | ---: | --- |
| A Gunstig næringstetthet | 35 | fiber/100 g, fiber/100 kcal, protein/100 kcal, mikronæring/100 kcal |
| B Uheldig næringsbelastning | 35 | salt/100 g, salt/porsjon (oppskrift), mettet fett/100 g, tilsatt sukker/100 g (ev. totalt sukker som proxy), energitetthet kcal/100 g |
| C Makroprofil/forholdstall | 20 | fiber/karbohydrat, sukker/karbohydrat, mettet fett/totalt fett |
| D Reservert (ikke implementert) | 10 | — |

**Reservert vekt (D = 10):** IKKE en aktiv delskår. Den er holdt av til fremtidig
komposisjonsbasert kalibrering og inngår **verken** i verdien **eller** i confidence-nevneren – samme
mønster som `HEALTH_INSCOPE_WEIGHT_TOTAL` i 1.1.0. Nevneren for dekning/confidence er derfor summen av
de **databærende** delskårenes vekt: `HEALTH_V2_INSCOPE_WEIGHT_TOTAL = 90` (35 + 35 + 20).

## Basislag: per 100 g, per 100 kcal, per porsjon

- **Per 100 g:** kcal, protein, fett, mettet fett, karbohydrat, fiber, totalt/tilsatt sukker, salt,
  mikronæringsstoffer. Grunnlaget for de fleste komponentene.
- **Per 100 kcal:** fiber, protein og mikronæringsstoffer (krever `kcal` > 0). Måler næringstetthet
  *per energi*, slik at energirike varer ikke får ufortjent høy næringstetthet.
- **Per porsjon (kun oppskrift):** salt per porsjon (måltidsnært saltmål). Krever porsjonsmasse
  (`Σ løst masse / servings`). Mangler porsjonsgrunnlag eller saltdata, utelates per-porsjon-
  komponenten og det legges en caveat – kun per-100-g/per-100-kcal brukes da.

## Delskår-avbildning (FORELØPIGE terskler)

Alle konstanter er eksplisitte i `healthV2.ts` og markert som foreløpige/kalibrerbare.

**A – Gunstig næringstetthet** `[0,100]`, snitt av tilgjengelige signaler:
- fiber/100 g: `clamp(fiber / 10 × 100)` (10 g/100 g = full)
- fiber/100 kcal: `clamp((fiber/kcal×100) / 3 × 100)`
- protein/100 kcal: `clamp((protein/kcal×100) / 10 × 100)`
- mikronæring/100 kcal: snitt av tilgjengelige stoffers dekningsratio (capet 1 mot referansetetthet)

Tilgjengelig hvis minst ett signal finnes (fiber eller protein, ev. mikronæring).

**B – Uheldig næringsbelastning** `[0,100]` (høyere = lavere belastning), vektet snitt av:
- salt (vekt 1): `100 − min(salt×20, 80)` per 100 g, snittet med per-porsjon `100 − min(salt_porsjon×30, 80)`
- mettet fett (vekt 1): `100 − min(satfat×3, 60)`
- sukker (vekt 1,2): tilsatt sukker `100 − min(added×4, 80)`; **mangler tilsatt** → totalt sukker som
  **svakere proxy** `100 − min(total×2, 50)` (mildere straff) + caveat + lavere confidence
- energitetthet (vekt 0,6, moderat): `100 − min(max(0, kcal−100)×0,08, 100)`

**Krever salt, mettet fett OG sukker** (tilsatt eller totalt). Mangler ett, er B «ikke tilgjengelig» –
fravær antas ALDRI å være 0 (samme prinsipp som 1.1.0). Energitetthet er valgfri.

**C – Makroprofil/forholdstall** `[0,100]`, snitt av tilgjengelige forhold:
- karbohydratkvalitet (krever karbohydrat > 0): snitt av fiber/karbo `clamp(ratio/0,2×100)` og
  sukker/karbo `(1 − sukker/karbo)×100`
- fettkvalitet (krever fett > 0): mettet/totalt fett `(1 − mettet/fett)×100`

## Sammensetning (renormalisering)

```
value = Σ_tilgjengelig ( vekt_i / Σ_tilgjengelig vekt ) × delskår_i      → clamp [1, 100]
```
Mangler all helsedata, settes `value = 1` med `confidence = 0`.

## Hvorfor totalt sukker ≠ tilsatt sukker

`g_total_sugar` er mono-/disakkarider totalt (inkl. naturlig sukker i frukt/melk). `g_added_sugar` er
**tilsatt** sukker, som er det ernæringsfaglig relevante for belastning. Vi bruker tilsatt sukker når
kilden har et eget felt for det, og straffer det **hardere**. Matvaretabellen oppgir tilsatt sukker
(`Sukker`), så for korpus-ingrediensene bruker vi den reelle verdien. Når tilsatt sukker mangler
(f.eks. manuelt utfylt data uten feltet), bruker vi totalt sukker som **svakere proxy** – med mildere
straff, en tydelig caveat og en confidence-straff (`ADDED_SUGAR_PROXY_CONFIDENCE_FACTOR = 0,85`). Vi
antar **aldri** tilsatt = totalt.

## Mikronæringsstoffer

Strukturerte enheter (`mg_iron`, `mg_zinc`, `mg_calcium`, `mg_magnesium`, `mg_potassium`, `µg_folate`,
`µg_b12`, `µg_vitamin_d`, `mg_vitamin_c`, `mg_vitamin_e`, `µg_vitamin_a_rae`, `µg_iodine`,
`µg_selenium`). Hvert stoff sammenlignes mot en **foreløpig** referansetetthet per 100 kcal, grovt
utledet av NNR/Helsedirektoratets anbefalte daglige inntak fordelt på et 2000 kcal referansekosthold
(`ref_per_100kcal = RI / 20`). Mikronæring inngår bare i A når data finnes; fravær senker ikke skåren
(antas ikke 0). **Importert (ADR 0100):** Matvaretabellen-korpuset bærer nå disse stoffene som VALGFRIE
konstituenter (`OPTIONAL_NUTRIENT_MAPPING` i `@etisk-mat/matvaretabellen`) – de emiteres per ingrediens
der kilden har dem (varierer, f.eks. mangler enkelte B12/D/C/jod). Vit A leses som RAE (µg RAE), Vit E
som mg α-tokoferol-ekvivalenter.

## Oppskriftsnivå `health-recipe@1.2.0`

Rettens helseprofil beregnes fra **massevektede underliggende næringsdata** (aldri et naivt snitt av
ingrediensskårer): for hver enhet `rettens per 100 g = Σ(masse/100 × per100g) / Σ dekket masse × 100`,
normalisert mot **dekket** masse (udekkede linjer fortynner ikke – antas ikke 0). Profilen mates
gjennom NØYAKTIG de samme delskår-avbildningene som ingrediensnivået, pluss per-porsjon-salt der
porsjonsgrunnlag finnes. Forklaringen sier hvilke næringsstoffer som ble brukt/manglet, masse-
dekning, om totalt sukker ble brukt som proxy, og at modellen ikke vurderer prosessering/matrise,
biotilgjengelighet eller epidemiologiske matgruppeutfall.

## Confidence

```
coverage   = (sum av tilgjengelige delskårers vekt) / 90
confidence = coverage × (snitt av brukte bevisers confidence) × proxy-straff
             [oppskrift: × per-enhet-massedekning × linje-massedekning]
proxy-straff = 0,85 hvis totalt sukker brukt som proxy for tilsatt sukker, ellers 1
```

Confidence trekkes IKKE ned for de bevisst avgrensede delskårene (prosessering/matrise,
biotilgjengelighet, epidemiologi).

## Fallback til `health@1.1.0` (manuelt utfylte ingredienser)

Matvaretabellen dekker mange ingredienser, men ikke alle. Ingredienser som mangler i Matvaretabellen
må ofte tildeles data manuelt, og da finnes kanskje bare de grunnleggende makroene
(`g_fiber`/`g_protein` + `g_salt`/`g_sugar`/`g_saturated_fat`). For disse er **`health@1.1.0`** den
naturlige fallbacken – den er fortsatt fullt dokumentert i [`health-1.1.0.md`](health-1.1.0.md) (og den
fulle målmetodikken i [`health-1.0.0.md`](health-1.0.0.md)) nettopp for å kunne velges ved behov.
1.2.0 og 1.1.0 lever side om side bak hver sin `formulaVersion`; valg av modell per ingrediens/oppskrift
gjøres av konsumenten ut fra hvilke data som finnes.

## Aktiv i appen (ADR 0100)

- **Ingrediens:** `ingredientHealthScore` velger `health@1.2.0` når ingrediensen har utvidet
  næringsdata (energi/fett/karbohydrat/tilsatt sukker/mikronæring), ellers `health@1.1.0`. Vist på
  ingrediens-detaljsiden; næringstabellen viser nå også mikronæring og tilsatt sukker.
- **Oppskrift:** `recipeScoresV1` beregner rettens helse med `health-recipe@1.2.0` og **re-baser
  etikk-skåren** på den.

## Per-porsjon-mikronæring i næringspanelet

Oppskriftens faktabaserte næringspanel («Næring per porsjon») viser nå også mikronæring (mg/µg) etter
makroene, summert på samme måte som makroene: `Σ (linjemasse/100 × per-100-g-verdi) / servings`, med
fysisk enhet (mg/µg) etter enhetsprefikset. Mikronæring er **supplerende**: den påvirker ikke
`nutritionComplete`/dekningsmerket (makroene styrer det), og manglende stoff antas aldri å være 0 –
det utelates bare. Delvis dekkede mikronæringsverdier merkes med et samlet «delsum»-forbehold.
Beregningen ligger i `estimateRecipeNutrientsPerServing` (`micronutrientsPerServing`); dette er
faktatall (ADR 0021), ikke en skår. (Helse-skåren bruker allerede mikronæring via den massevektede
profilen.)

## Gjenstår (TODO – kalibrering)

- [x] Kalibrere tersklene mot kildebelagte referanser (gjort i **`health@1.2.1`**, ADR 0101 – EU-
      ernæringspåstander/FSA/WCRF/Helsedir, sanity-sjekket mot Matvaretabellen-distribusjonen).
      Se [health-1.2.1.md](health-1.2.1.md).
- [ ] Finkalibrering: kategorispesifikke grenser (FSA/Nøkkelhullet) og kalibrering av
      mikronæringsreferansene mot faktiske RI-tabeller når korpuset vokser.
- [ ] Vurdere om de 10 reserverte vektpoengene (D) skal tas i bruk til en fremtidig komposisjonskomponent.
