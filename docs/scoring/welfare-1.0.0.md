# Dyrevelferdsformel `welfare@1.0.0` (ingrediensnivå)

> **Status:** GODKJENT struktur/vekter (repo-eier), implementert i `@etisk-mat/scoring`
> (`welfareScoreV1`). Ingen velferdspåstand uten kildebelagt `EvidenceItem`. Se forslaget i
> `proposals/03-dyrevelferd.md` og ADR 0034.

## Virkeområde

Gjelder ingredienser med **direkte animalsk produksjon**: kategoriene `kjøtt`, `fisk_skalldyr`, `egg` og
`meieri`, og animalske varer i andre kategorier, som honning, majones og gelatin (`isWelfareRelevant`,
[ADR 20261226-s80c](../adr/20261226-s80c-animalsk-opphav-som-egenskap-ved-ingrediensen.md)). Varer med ukjent
innhold regnes med til det er avklart. Øvrige ingredienser får `not_applicable` med begrunnelse – indirekte
natur-/dyrepåvirkning fanges av miljøskåren (særlig biodiversitet/habitat). Resultattypen er derfor
`WelfareScoreV1Result`: enten `{ applicable: true, score, criticalFlags }` eller
`{ applicable: false, reason }`.

## Modell: Welfare Quality med fem vektede delskårer

| Delskår | Vekt | Bevisenhet |
| --- | ---: | --- |
| God fôring | 15 | `wq_feeding` |
| Godt miljø | 20 | `wq_environment` |
| God helse | 30 | `wq_health` |
| Hensiktsmessig atferd | 20 | `wq_behaviour` |
| Håndtering og slakt | 15 | `wq_slaughter` |

Hver bevisenhet er en kildebelagt delvurdering i `[0, 100]` med `valueBasis: "absolute"` og
`dimension: "welfare"` (nye enheter i domenets kontrollerte vokabular, se ADR 0034). Flere
observasjoner per delskår tolkes som scenarioer (ulike produksjonssystemer): den **konservative
(laveste)** publiseres, spennet vises, og samsvar inngår i confidence.

## Streng modell for fisk (`fisk_skalldyr`)

Manglende delskår antas **lav (20/100)**, ikke nøytral – oppdrettsfisk skal ikke få moderat gode
skårer uten arts- og systemspesifikke data (jf. Mattilsynets og Veterinærinstituttets
dødelighetstall). Antakelsene er ikke bevis: de inngår i verdien, men **ikke** i dekning/confidence,
og flagges i `caveats`. Villfanget fisk behandles foreløpig likt (føre-var); egne indikatorer for
fangstmetode/tid-til-død er utsatt til en senere versjon (forslagets åpne spørsmål 4).

For øvrige animalske kategorier re-normaliseres verdien over delskårene med bevis, som i
`health@1.0.0`/`environment@1.0.0`; helt uten data er verdien nedre grense (1) med confidence 0.

## Kritiske velferdsflagg

Delskår under terskelen **20** gir et kritisk velferdsflagg i resultatet (`criticalFlags`). Flaggene
mater **etikk-vetoet** (`ethics@1.0.0`) slik at alvorlige funn ikke skjules bak gode snitt på andre
akser.

## Confidence

```
coverage   = (sum av vektene til BEVISLAGTE delskårer) / 100   (strenge antakelser teller ikke)
confidence = coverage × (snitt av bevis-confidence) × (snitt av observasjonssamsvar)
```

## Inndata-kontrakt

Et bevis brukes bare hvis `subjectType="ingredient"` & `subjectId=ingredient.id`,
`dimension="welfare"`, `valueBasis="absolute"` og `valueUnit` er en `wq_*`-enhet; verdien clampes til
`[0, 100]`. `dataVersion = "welfare-quality@1.0.0"`. Skårens `basis` er `unspecified` (vurdering av
produksjonssystem, ikke per mengde).

## Gjenstår

- Arts- og systemspesifikke norske data (Veterinærinstituttet, Mattilsynet) som faktiske bevis.
- Eksplisitte fiskeindikatorer (dødelighet, avlusing, vannkvalitet, slaktemetode) som egne bevistyper.
- Egne indikatorer for villfanget fisk (fangstmetode, tid til død). Til da brukes
  [rubrikken for villfanget fisk](welfare-rubric-wild-fish-0.1.0.md).
- Oppskriftsaggregering for velferd (massevektet over animalske ingredienser).
