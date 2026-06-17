# Health-formel `health@1.1.0` (ingrediensnivå)

> **Status:** GODKJENT (repo-eier), implementert i `@etisk-mat/scoring` (`healthScoreV1`). Re-skoper
> `health@1.0.0` (ADR 0032) til de **databærende** delskårene, jf. ADR 0096. Verdiene og vektratioene
> er uendret; det er bare confidence-nevneren og forklaringen som endres. Ingen helsepåstand uten
> kildebelagt `EvidenceItem`. 1.0.0-dokumentet beholdes som historikk for den fulle målmetodikken.

## Hva som endret seg fra 1.0.0

`health@1.0.0` hadde fem delskårer, men tre av dem (matrise/prosessering, biotilgjengelighet,
utfallsdata) hadde ingen egnet kilde for **noen** oppskrift. De lå likevel i confidence-nevneren
(`/100`) og la et konstant, likt trekk på sikkerheten for alle oppskrifter. Det blåste opp
usikkerheten uten å si noe om forskjellen mellom oppskrifter (ADR 0096).

I 1.1.0 består den aktive formelen kun av delskårene med datagrunnlag i dag:

| Delskår | Vekt | Datagrunnlag |
| --- | ---: | --- |
| Næringstetthet | 30 | `g_fiber`, `g_protein` (per 100 g) |
| Uheldig belastning | 25 | `g_salt`, `g_sugar`, `g_saturated_fat` (per 100 g) |

De tre øvrige delskårene fra ADR 0032 er **ikke en del av den aktive formelen**, men nevnes som ett
samlet forbehold på skåren («Ikke vurdert ennå (gjelder alle oppskrifter likt …)»). De lyser opp igjen
med en ny formelversjon når egne bevistyper innføres.

## Delskår-avbildning (uendret fra 1.0.0)

**Næringstetthet** `[0, 100]`, tilgjengelig hvis fiber eller protein finnes:
```
40 (base) + min(fiber_g × 5, 35) + min(protein_g × 2.5, 25)   → clamp [0, 100]
```

**Uheldig belastning** `[0, 100]` (høyere = lavere belastning), tilgjengelig **kun når alle tre**
negative næringsstoffene er kildebelagt:
```
100 (base) − min(salt_g × 20, 50) − min(sugar_g × 2, 30) − min(satfat_g × 3, 30)   → clamp [0, 100]
```
Fravær av et negativt næringsstoff er ikke «null belastning»; mangler ett tall er delskåren «ikke
tilgjengelig». Et kildebelagt `0` teller som fullt grunnlag.

## Sammensetning (re-normalisering, uendret)

```
value = Σ_tilgjengelig ( vekt_i / Σ_tilgjengelig vekt ) × delskår_i      → clamp [1, 100]
```
Mangler all helsedata, settes `value = 1` med `confidence = 0`.

## Confidence (endret nevner, ADR 0096)

```
INSCOPE  = 55   (= 30 + 25, summen av de databærende delskårenes vekt)
coverage   = (sum av vektene til tilgjengelige delskårer) / INSCOPE
confidence = coverage × (snitt av brukte bevisers confidence)
```
Begge databærende delskårer dekket ⇒ `coverage = 1,0`. Dekker bare næringstetthet ⇒ `coverage = 30/55`.
Slik måler `coverage` den **oppskriftsspesifikke** mangelen (det som skiller oppskrifter), ikke den
strukturelle mangelen som gjelder alle.

## Forklarbarhet

Én faktor per databærende delskår, med vekt re-basert til `INSCOPE` (faktorvektene summerer til 1,0),
re-normalisert andel, rå delskår-verdi og brukte `EvidenceItem`. Delskårer som ennå ikke vurderes for
noen oppskrift listes i ett `caveats`-punkt.

## Inndata-kontrakt

Et bevis brukes bare hvis `subjectType="ingredient"` & `subjectId=ingredient.id`, `dimension="health"`,
`valueBasis="per_100g"`, og `valueUnit` er en støttet enhet. Første treff per enhet vinner.
`dataVersion = "health-subscores@1.0.0"` (inndata-kontrakten er uendret).

## Gjenstår

- Egne bevistyper + avbildning for prosessering, biotilgjengelighet og matgruppe-utfall – innføres
  som en ny formelversjon som utvider `INSCOPE` tilbake.
- Finjustering av delskår-avbildningene mot Matvaretabellen/NNR-data.
