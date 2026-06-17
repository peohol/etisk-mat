# Miljø-formel `environment@1.1.0` (ingrediensnivå)

> **Status:** GODKJENT (repo-eier), implementert i `@etisk-mat/scoring` (`environmentScoreV1`).
> Re-skoper `environment@1.0.0` (ADR 0033) til de **databærende** delskårene, jf. ADR 0096. Verdiene,
> vektene og scenariohåndteringen er uendret; det er bare confidence-nevneren og forklaringen som
> endres. Ingen miljøpåstand uten kildebelagt `EvidenceItem`. 1.0.0-dokumentet beholdes som historikk.

## Hva som endret seg fra 1.0.0

`environment@1.0.0` hadde sju delskårer. Seks av dem har faktisk kilder i datasettet (Poore & Nemecek,
AGRIBALYSE, DeDuCE), men den sjuende – norsk logistikk/sesong/kjølekjede – hadde ingen kilde for
**noen** oppskrift og lå likevel i confidence-nevneren (`/100`). Det la et konstant, likt trekk på
sikkerheten for alle oppskrifter (ADR 0096).

I 1.1.0 består den aktive formelen av de seks databærende delskårene:

| Delskår | Vekt | Datagrunnlag |
| --- | ---: | --- |
| Klimagassutslipp (inkl. arealbruksendr.) | 25 | `kg_co2e` per kg |
| Landbruk / arealbeslag | 15 | `m2_land` per kg |
| Biodiversitet / habitat / avskoging | 20 | `biodiversity_risk` (DeDuCE-risikoflagg, basis `absolute`) |
| Vannbruk (knapphetsvektet) | 10 | `l_water_scarcity`, ev. proxy `l_water` |
| Eutrofiering og forsuring | 10 | `g_so2e` / `g_po4e` per kg |
| Pesticid-/økotoksisk belastning | 10 | `ctue_ecotox` per kg (AGRIBALYSE) |

Logistikk-delskåren fra ADR 0033 er **ikke en del av den aktive formelen**, men nevnes som ett samlet
forbehold på skåren («Ikke vurdert ennå (gjelder alle oppskrifter likt …)»). Den lyser opp igjen med en
ny formelversjon når logistikk-/sesong-/kjølekjedebevis innføres.

## Scenarioer og delskår-avbildning (uendret fra 1.0.0)

Flere bevis for samme indikator tolkes som scenarioer; publisert verdi bruker det konservative (verste)
scenarioet, spennet vises i forklaringen, og sprik mellom scenarioer senker confidence (samsvar).
Log-avbildningene per indikator er uendret (se `environment-1.0.0.md`).

## Sammensetning (re-normalisering, uendret)

```
value = Σ_tilgjengelig ( vekt_i / Σ_tilgjengelig vekt ) × delskår_i      → clamp [1, 100]
```
Mangler alle miljødata, settes `value = 1` med `confidence = 0`.

## Confidence (endret nevner, ADR 0096)

```
INSCOPE  = 90   (= 25 + 15 + 20 + 10 + 10 + 10)
coverage   = (sum av vektene til tilgjengelige delskårer) / INSCOPE
confidence = coverage × (snitt av brukte bevisers confidence) × (snitt av scenariosamsvar)
```
Alle seks delskårer dekket ⇒ `coverage = 1,0`. Slik måler `coverage` den **oppskriftsspesifikke**
mangelen (mangler denne retten et miljøtall?), ikke den strukturelle mangelen som gjelder alle.

## Forklarbarhet

Én faktor per databærende delskår, med vekt re-basert til `INSCOPE` (faktorvektene summerer til 1,0).
Databærende delskårer som mangler data for nettopp denne ingrediensen/oppskriften merkes fortsatt
«ikke tilgjengelig» (det er en reell, oppskriftsspesifikk mangel). Logistikk listes i
«Ikke vurdert ennå»-forbeholdet.

## Inndata-kontrakt

Et bevis brukes bare hvis `subjectType="ingredient"` & `subjectId=ingredient.id`,
`dimension="environment"`, riktig `valueBasis` og en støttet `valueUnit`.
`dataVersion = "environment-subscores@1.0.0"` (inndata-kontrakten er uendret).

## Gjenstår

- Egen bevistype + avbildning for norsk logistikk/sesong/kjølekjede – innføres som en ny formelversjon
  som utvider `INSCOPE` tilbake.
- Kalibrering av log-avbildningene og knapphetsvektet vann mot kildebelagt data.
