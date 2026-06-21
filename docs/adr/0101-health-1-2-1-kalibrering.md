# ADR 0101: Kalibrering av helseskåren `health@1.2.1` mot kildebelagte referanser

- Status: Akseptert
- Dato: 2026-06-21
- Relaterte: ADR 0100 (health@1.2.0 nutrient profiling), ADR 0096 (re-skoping/databærende delskårer),
  ADR 0058 (kontrollert Matvaretabellen-utvidelse)

## Kontekst

`health@1.2.0` (ADR 0100) innførte en bredere, rent komposisjonsbasert nutrient-profiling-modell, men
**terskelkonstantene var bevisst foreløpige og «runde» anslag** (f.eks. «høyt fiberinnhold = 10 g/100 g»,
«protein = 10 g/100 kcal», «mettet fett-trekk = 3 per gram»). Dokumentet og ADR 0100 markerte
kalibrering mot fordeling/referanseverdier som gjenstående arbeid.

Konsekvensen av ukalibrerte terskler var systematiske skjevheter:

- **For strenge gunstig-terskler:** fiber 10 g/100 g og protein 10 g/100 kcal (= 40 E%) ligger over
  nesten hele matvarespennet, så genuint fiber-/proteinrike varer ble underbelønnet.
- **For milde belastnings-terskler:** mettet fett ga bare ~15 trekk ved 5 g/100 g (FSA-rødt nivå), og
  energitetthet ble knapt straffet.

## Beslutning

Kalibrer tersklene til **etablerte, kildebelagte referanser** og bump til `health@1.2.1` /
`health-recipe@1.2.1`. **Strukturen er uendret** fra 1.2.0 – samme tre databærende delskårer
(A gunstig næringstetthet 35, B uheldig belastning 35, C makroprofil 20), samme renormalisering over
de databærende 90, samme confidence-modell og samme avgrensninger. **Bare terskelkonstantene endres.**

### Referanseankre (kilder)

1. **EU-ernæringspåstander** (Forordning (EF) nr. 1924/2006 – brukes på norske produkter):
   - «Høyt fiberinnhold» = ≥ 6 g/100 g *eller* ≥ 3 g/100 kcal → full fiber-delpoeng.
   - «Høyt proteininnhold» = ≥ 20 % av energien fra protein = 5 g protein/100 kcal → full protein-delpoeng.
   - «Lavt saltinnhold» ≤ 0,3 g/100 g, «lavt innhold av mettet fett» ≤ 1,5 g/100 g → milde trekk her.
2. **FSA front-of-pack-trafikklys** (rød/gul/grønn per 100 g – mye brukt som nordisk referanse):
   - Salt rødt ≥ 1,5 g/100 g → moderat-sterkt trekk (verdi ~55).
   - Mettet fett rødt ≥ 5 g/100 g → 50 trekk (midtpunkt).
   - Sukker rødt ≥ 22,5 g/100 g → mot taket (tilsatt sukker straffes hardest).
3. **WCRF energitetthet:** < 125 kcal/100 g = lav (fri); skalaen straffer energitette varer merkbart.
4. **Helsedirektoratet/NNR 2023:** salt ≤ 5 g/dag → måltidsnært per-porsjon-mål (~1,7 g/måltid).
   Mikronæringsreferansene (per 100 kcal) er uendret fra 1.2.0 (utledet av RI/20).

### Endrede konstanter (1.2.0 → 1.2.1)

| Konstant | 1.2.0 | 1.2.1 | Anker |
|---|---|---|---|
| `FIBER_PER_100G_HIGH` | 10 | **6** | EU «høyt fiberinnhold» |
| `PROTEIN_PER_100KCAL_HIGH` | 10 | **5** | EU «høyt proteininnhold» (20 E%) |
| `ENERGY_DENSITY_FREE_KCAL` | 100 | **125** | WCRF lav energitetthet |
| `ENERGY_DENSITY_PENALTY_PER_KCAL` | 0,08 | **0,15** | merkbart trekk for energitette varer |
| `SALT_PENALTY_PER_G` | 20 | **30** | FSA salt rødt 1,5 g → ~45 trekk |
| `SATFAT_PENALTY_PER_G` | 3 | **10** | FSA mettet fett rødt 5 g → 50 trekk |
| `SATFAT_PENALTY_CAP` | 60 | **70** | – |

Uendret (allerede godt forankret): `FIBER_PER_100KCAL_HIGH` (3), `SALT_SERVING_PENALTY_PER_G` (30),
tilsatt/totalt sukker-trekkene, `FIBER_CARB_RATIO_HIGH` (0,2), belastningsvektene og
mikronæringsreferansene.

### Sanity-sjekk mot korpuset

Tersklene er kontrollert mot Matvaretabellen-korpusets faktiske fordeling (n = 47 ingredienser, per
100 g): fiber p90 ≈ 9,4; protein per 100 kcal p90 ≈ 9,6; energi p75 ≈ 345 kcal; salt/mettet fett er
sterkt høyreskjeve (få, men ekstreme verdier). Ankrene gir en fornuftig spredning over korpuset uten å
mette på 100/0 for vanlige varer.

## Konsekvenser

- Helseskårene endres for ingredienser og oppskrifter (forventet – det er hele poenget). Eksempel:
  en rett med 5 g fiber/100 g går fra 50 → 83 på fiber-delskåren. Alt er fortsatt eksempeldata/ikke
  publisert på reelle påstander; ingen lagret skår med `health@1.2.0` finnes i `data/`.
- 1.2.0 pensjoneres fra koden (repo-presedens for erstattede versjoner) men beholdes som historikk i
  `docs/scoring/health-1.2.0.md`. 1.1.0 beholdes uendret som fallback for varer med kun makrodata.
- Web re-beregner skårene live (`recipeScoresV1`/`ingredientHealthScore`), så visningen tar 1.2.1 i
  bruk uten datamigrasjon. Eventuelle lagrede pipeline-skårer re-skåres via oppdateringsagenten (ADR
  0068) når de blir utdaterte.
- **Rettens etikkskår bumpes til `ethics-recipe@1.0.1`** (komposisjonsgeometrien er uendret). Etikk
  komponerer `health.value` direkte, så kalibreringen endrer etikkverdien. Uten versjonsbumpet kunne
  ikke staleness-/re-åpningslogikken (`isScoreStale`) skille en `ethics_below_threshold`-forkastning
  laget med gammel helse-kalibrering fra en ny – arkiverte forkastninger hopper over re-skåring og
  lagrer kun `ethics.formulaVersion`. Bumpet enkoder helse-inndata-avhengigheten (Codex P2).
- Tersklene er fortsatt **heuristiske** og kan finkalibreres når korpuset vokser; ikke en validert
  medisinsk helsevurdering.

## Alternativer vurdert

- **Versjonere konstantene parametrisk (beholde 1.2.0 og 1.2.1 i kode samtidig):** forkastet – mer
  kompleksitet uten gevinst, og repoet pensjonerer erstattede formelversjoner fra kode (beholder dem i
  docs). 1.2.0 var dessuten bare timer gammelt og hadde ingen lagrede skårer å bevare reproduserbart.
- **Rene persentil-terskler fra korpuset:** forkastet som *primær*anker – korpuset er lite (n = 47) og
  ikke representativt for et kosthold; offisielle påstands-/merkegrenser er mer robuste og etterprøvbare.
  Korpusfordelingen brukes som sanity-sjekk, ikke som kilde.
