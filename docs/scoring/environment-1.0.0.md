# Miljøformel `environment@1.0.0` (ingrediensnivå)

> **Status:** GODKJENT struktur/vekter (repo-eier), implementert i `@etisk-mat/scoring`
> (`environmentScoreV1`). Avløser placeholder-skåren når forbrukerne migreres. Ingen miljøpåstand uten
> kildebelagt `EvidenceItem`. Se forslaget i `proposals/02-miljo.md` og ADR 0033.

## Modell: sju vektede delskårer

| Delskår | Vekt | Datagrunnlag i 1.0.0 |
| --- | ---: | --- |
| Klimagassutslipp (inkl. arealbruksendring) | 25 | `kg_co2e` per kg |
| Landbruk / arealbeslag | 15 | `m2_land` per kg |
| Biodiversitet / habitat / avskoging | 20 | `biodiversity_risk` – **DeDuCE-risikoflagg** [0,100], ikke per-kg (ADR 0044) |
| Vannbruk (knapphetsvektet) | 10 | `l_water_scarcity` (P&N stress-weighted) når tilgjengelig; ellers proxy `l_water` (ADR 0040) |
| Eutrofiering og forsuring | 10 | `g_so2e` (forsuring) + `g_po4e` (eutrofiering) per kg – **tent fra P&N** (ADR 0039) |
| Pesticid- og økotoksisk belastning | 10 | `ctue_ecotox` (ferskvanns-økotoksisitet per kg) – **tent fra AGRIBALYSE v3.2** (ADR 0042) |
| Norsk logistikk / sesong / kjølekjede | 10 | Krever logistikkbevis – **ikke tilgjengelig ennå** |

Vektene (25/15/20/10/10/10/10) er **vedtatt**. Den interne avbildningen fra LCA-tall til
delskår-verdi er **foreløpig** og kan finjusteres uten å endre den vedtatte strukturen.

## Scenariohåndtering (vedtatt prinsipp, valgt standard)

Flere `EvidenceItem` for samme indikator tolkes som **scenarioer** (f.eks. norsk drivhus vs.
importert friland). Standardvalg ved ukjent opprinnelse (dokumentert i ADR 0033):

- Publisert delskår bruker det **konservative (verste)** scenarioet – føre-var, ingen ukildet
  gunstig antakelse.
- **Spennet** (beste–verste per kg) vises i forklaringen.
- **Samsvar** mellom scenarioene (min/maks-forhold) inngår i confidence; stort sprik → lav confidence.

## Delskår-avbildning (foreløpig)

LCA-intensiteter spenner flere størrelsesordener (grønnsaker ~0,5 vs. storfe ~60 kg CO₂e/kg), så
avbildningen er logaritmisk – lineær skala ville visket ut forskjellene mellom plantevarer.
Alle verdier normaliseres til per kg (`per_100g`-bevis ganges med 10).

```
Klima:  100 − 20 · log2(1 + kgCO2e_per_kg)            → clamp [0, 100]
Areal:  100 − 16 · log2(1 + m2_per_kg)                → clamp [0, 100]
Vann:   100 − 18 · log2(1 + l_per_kg / 100)           → clamp [0, 100]   (UVEKTET volum, se under)
```

Vann-delskåren bruker rått vannvolum som **midlertidig proxy**; den vedtatte indikatoren er
knapphetsvektet vannbruk. Dette flagges alltid i `caveats` og rettes når knapphetsvektede tall
(f.eks. AWARE-faktorer) innføres som egen bevistype.

## Sammensetning og confidence

Som `health@1.0.0`: verdien re-normaliseres over delskårene med datagrunnlag og clampes til
`[1, 100]`; uten data settes `value = 1` (nedre grense) med `confidence = 0`.

```
coverage   = (sum av vektene til tilgjengelige delskårer) / 100
confidence = coverage × (snitt av bevis-confidence) × (snitt av scenariosamsvar)
```

Dette følger rubrikken i `docs/scoring/principles.md`: kildekvalitet × dekning × samsvar.

## Forklarbarhet

`ScoreExplanation` har én faktor per delskår med vekt, re-normalisert andel, rå delskår-verdi,
avbildningsformel, scenariospenn og `EvidenceItem`-id-er. Delskårer uten data merkes eksplisitt med
årsak i `caveats`.

## Inndata-kontrakt

Et bevis brukes bare hvis `subjectType="ingredient"` & `subjectId=ingredient.id`,
`dimension="environment"`, `valueBasis` ∈ {`per_kg`, `per_100g`} og `valueUnit` er en støttet enhet.
**Alle** treff per enhet beholdes som scenarioer (ulikt `health@1.0.0`, der første treff vinner).
`dataVersion = "environment-subscores@1.0.0"`.

## Gjenstår

- Egne bevistyper + avbildning for biodiversitet, eutrofiering/forsuring, pesticider og norsk
  logistikk (hver med egen metodikk-godkjenning).
- Knapphetsvektet vannbruk (erstatter volum-proxyen).
- Kalibrering av log-avbildningene mot Poore & Nemecek-fordelinger og norske kilder.
- Migrere placeholder-forbrukere og oppskriftsaggregering til 1.0.0.
