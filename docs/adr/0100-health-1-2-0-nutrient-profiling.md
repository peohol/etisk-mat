# ADR 0100: Utvidet helseskår `health@1.2.0` (nutrient profiling) + nye næringsenheter

- Status: Akseptert
- Dato: 2026-06-21
- Relaterte: ADR 0010 (enhetsvokabular), ADR 0032 (health@1.0.0), ADR 0096 (re-skoping/databærende
  delskårer), ADR 0058 (kontrollert Matvaretabellen-utvidelse)

## Kontekst

Den aktive `health@1.1.0` (ADR 0096) bruker bare fiber/protein (positivt) og salt/sukker/mettet fett
(negativt) per 100 g. Vi ønsket en bredere, men fortsatt **rent komposisjonsbasert** helseskår som
utnytter mer av næringsdataene fra godkjente nutrition-kilder (Matvaretabellen) med NNR 2023 /
Helsedirektoratet som metodisk grunnlag, uten å gå inn i ernæringsmedisinske områder vi ikke har data
for.

Bevisst utenfor scope (ikke implementert/simulert): matrise/prosessering (NOVA), biotilgjengelighet/
interaksjoner, og epidemiologiske matgruppeutfall. Dette er en **nutrient profiling-modell**, ikke en
komplett ernæringsmedisinsk fasit.

## Beslutning

### 1. Nye næringsenheter (`EvidenceValueUnit`)

Utvidet det kontrollerte vokabularet (ADR 0010) med:

- **Sukker-skille:** `g_total_sugar` (mono-/disakkarider totalt) og `g_added_sugar` (tilsatt sukker,
  kun når kilden har eget felt). `g_sugar` beholdes som **legacy-alias** for totalt sukker
  (bakoverkompatibelt for eksisterende import/visning); nye formler foretrekker `g_total_sugar`.
- **Mikronæringsstoffer:** `mg_iron`, `mg_zinc`, `mg_calcium`, `mg_magnesium`, `mg_potassium`,
  `µg_folate`, `µg_b12`, `µg_vitamin_d`, `mg_vitamin_c`, `mg_vitamin_e`, `µg_vitamin_a_rae`,
  `µg_iodine`, `µg_selenium`.

DB-CHECK-en speiles i migrasjon `…20260621120000` (synker samtidig inn `g_per_ml`).

### 2. Matvaretabellen-mapping

`Mono+Di` (totalt sukker) mappes til BÅDE `g_total_sugar` (kanonisk) og `g_sugar` (legacy), med
identisk verdi. **Tilsatt sukker** (`Sukker` → `g_added_sugar`) og **mikronæringsstoffer**
(`mg_*`/`µg_*`) importeres nå som VALGFRIE konstituenter (`OPTIONAL_NUTRIENT_MAPPING`): de emiteres per
ingrediens der kilden faktisk har dem (varierer; aldri antatt 0). Korpuset (47 rader) ble beriket via
`enrichSnapshot.ts` mot lokalt nedlastet `foods.json`/`sources.json` – makroverdiene er uendret/
verifisert, porsjonsdata bevart, hashene reberegnet. Verifiserte ekte nutrientId-er/enheter (Vit A som
RAE, Vit E som mg-ATE). Ingen fullimport, ingen live-API-kall i runtime.

**Aktiv i appen:** `ingredientHealthScore` velger `health@1.2.0` ved utvidet næringsdata, ellers
`health@1.1.0`. `recipeScoresV1` beregner rettens helse med `health-recipe@1.2.0` og re-baser etikk på
den. Ingrediens-detaljsidens næringstabell viser nå mikronæring + tilsatt sukker (mg/µg), og helse-
forklaringen («Hvorfor?») beskriver de tre delskårene i klartekst.

### 3. `health@1.2.0` og `health-recipe@1.2.0`

Tre databærende delskårer + 10 reserverte (ikke-implementerte) vektpoeng:

| Delskår | Vekt | Komponenter |
| --- | ---: | --- |
| A Gunstig næringstetthet | 35 | fiber/100 g, fiber/100 kcal, protein/100 kcal, mikronæring/100 kcal |
| B Uheldig næringsbelastning | 35 | salt/100 g + salt/porsjon, mettet fett/100 g, tilsatt (ev. totalt) sukker/100 g, energitetthet |
| C Makroprofil/forholdstall | 20 | fiber/karbo, sukker/karbo, mettet/totalt fett |
| D Reservert | 10 | ikke implementert |

Nevneren for dekning/confidence er de **databærende** 90 vektpoengene (samme mønster som
`HEALTH_INSCOPE_WEIGHT_TOTAL` i 1.1.0); de 10 reserverte teller ikke. Verdien renormaliseres over
tilgjengelige av A/B/C. Oppskriftsskåren beregnes fra rettens **massevektede** næringsprofil (aldri
naivt snitt av ingrediensskårer) gjennom de SAMME avbildningene, med per-porsjon-salt der
porsjonsgrunnlag finnes.

Manglende negative næringsstoff antas ALDRI å være 0; manglende data senker confidence og forklares.

### 4. Terskler er foreløpige

Alle terskler er eksplisitte konstanter merket som FORELØPIGE/kalibrerbare. Mikronæringsreferansene er
grovt utledet av NNR/Helsedirektoratets RI fordelt på et 2000 kcal kosthold. Modellen presenteres
**ikke** som klinisk validert. TODO: kalibrering mot Matvaretabellen-distribusjon og NNR/
Helsedirektoratet.

### 5. Bakoverkompatibilitet

`health@1.0.0`/`1.1.0` og `health-recipe@1.1.0` beholdes UENDRET bak sine versjoner. 1.1.0 er den
dokumenterte fallbacken for ingredienser som bare har grunnleggende makrodata (f.eks. manuelt utfylte
varer som ikke finnes i Matvaretabellen). Valg av modell gjøres av konsumenten.

## Konsekvenser

- Bredere, mer informativ helseskår som fortsatt er forklarbar og kildebelagt.
- `g_total_sugar` lagres i tillegg til `g_sugar`; tilsatt sukker + mikronæring importeres der kilden
  har dem (~25 næringsbevis per korpus-ingrediens i stedet for 10). Berørte enhets-/teller-tester er
  oppdatert til påkrevd+valgfri-modellen; de Postgres-baserte seed-testene fikk romsligere timeout
  (større datasett).
- Ny migrasjon må kjøres manuelt før data med de nye enhetene skrives til DB.

## Alternativer vurdert

- **Endre `health@1.1.0` på plass:** forkastet – formler skal versjoneres; 1.1.0 trengs som fallback.
- **Rename `g_sugar` → `g_total_sugar` i importen:** forkastet – ville brutt mange eksisterende
  konsumenter (web-visning, aggregatorer, tester) uten gevinst. Dual-emit + legacy-alias er en ryddig
  migrasjonstilstand.
- **Importere tilsatt sukker = totalt sukker:** forkastet – ernæringsfaglig feil; vi lar tilsatt
  sukker mangle og bruker totalt som tydelig merket proxy.
- **Implementere prosessering/biotilgjengelighet/epidemiologi nå:** utenfor scope (ingen egnet data).
