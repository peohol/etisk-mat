# Health-formel `health@1.0.0` (ingrediensnivå)

> **Status:** GODKJENT struktur/vekter (repo-eier), implementert i `@etisk-mat/scoring`
> (`healthScoreV1`). Avløser den heuristiske `health@0.2.0` på ingrediensnivå når forbrukerne migreres
> (oppskriftsaggregeringen kjører foreløpig fortsatt på 0.2.0). Ingen helsepåstand uten kildebelagt
> `EvidenceItem`. Se forslaget i `proposals/01-helse.md` og ADR 0032.

## Modell: fem vektede delskårer

| Delskår | Vekt | Datagrunnlag i 1.0.0 |
| --- | ---: | --- |
| Næringstetthet | 30 | `g_fiber`, `g_protein` (per 100 g) |
| Uheldig belastning | 25 | `g_salt`, `g_sugar`, `g_saturated_fat` (per 100 g) |
| Matrise og prosessering | 15 | Krever prosesseringsbevis – **ikke tilgjengelig ennå** |
| Biotilgjengelighet og interaksjoner | 10 | Krever biotilgjengelighetsbevis – **ikke tilgjengelig ennå** |
| Utfallsdata for matgruppen | 20 | Krever matgruppe-utfallsbevis – **ikke tilgjengelig ennå** |

Vektene (30/25/15/10/20) er **vedtatt**. Den interne avbildningen fra næringsstoffer til
delskår-verdi er **foreløpig** og kan finjusteres uten å endre den vedtatte strukturen.

## Delskår-avbildning (foreløpig)

**Næringstetthet** `[0, 100]`, tilgjengelig hvis fiber eller protein finnes:
```
40 (base) + min(fiber_g × 5, 35) + min(protein_g × 2.5, 25)   → clamp [0, 100]
```

**Uheldig belastning** `[0, 100]` (høyere = lavere belastning), tilgjengelig **kun når alle tre**
negative næringsstoffene (salt, sukker, mettet fett) er kildebelagt:
```
100 (base) − min(salt_g × 20, 50) − min(sugar_g × 2, 30) − min(satfat_g × 3, 30)   → clamp [0, 100]
```
Fravær av et negativt næringsstoff er **ikke** det samme som «null belastning». Å starte fra 100 og
bare trekke fra de som finnes, ville gitt en ugunstig ingrediens en uberettiget høy skår basert på en
ukildet, gunstig antakelse. Mangler ett av de tre tallene, er delskåren «ikke tilgjengelig» (og
dekningen/​confidence faller deretter). Et kildebelagt `0` teller derimot som fullt grunnlag.

De tre øvrige delskårene returnerer «ikke tilgjengelig» til egne bevistyper innføres (prosessering,
biotilgjengelighet, matgruppe-utfall). De lyser opp uten endring i vektene når datagrunnlaget finnes.

## Sammensetning (re-normalisering)

Den samlede verdien re-normaliseres over delskårene som faktisk har datagrunnlag:
```
value = Σ_tilgjengelig ( vekt_i / Σ_tilgjengelig vekt ) × delskår_i      → clamp [1, 100]
```
Mangler all helsedata, settes `value = 1` (nedre grense, ikke en vurdering) med `confidence = 0`.

## Confidence

```
coverage   = (sum av vektene til tilgjengelige delskårer) / 100
confidence = coverage × (snitt av brukte bevisers confidence)
```
Lav dekning gir altså lav confidence, slik at delvise vurderinger holdes utenfor publisering.

## Forklarbarhet

`ScoreExplanation` har én faktor per delskår med: vekt, re-normalisert andel, rå delskår-verdi og
hvilke `EvidenceItem` som ble brukt. Delskårer uten data merkes eksplisitt med årsak i `caveats`.

## Inndata-kontrakt

Et bevis brukes bare hvis `subjectType="ingredient"` & `subjectId=ingredient.id`, `dimension="health"`,
`valueBasis="per_100g"`, og `valueUnit` er en støttet enhet. Første treff per enhet vinner.
`dataVersion = "health-subscores@1.0.0"`.

## Gjenstår

- Egne bevistyper + avbildning for prosessering, biotilgjengelighet og matgruppe-utfall (hver med
  egen metodikk-godkjenning).
- Finjustering av delskår-avbildningene mot Matvaretabellen/NNR-data.
- Migrere oppskriftsaggregeringen (`health-recipe`) til å bygge på 1.0.0.
