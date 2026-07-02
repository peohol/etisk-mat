# Velferdsrubrikker `welfare-rubric-turkey@0.1.0` (kalkun) og `welfare-rubric-duck@0.1.0` (and)

> **Status:** Foreslått, implementert i `@etisk-mat/scoring` (`mapTurkeyWelfareRubric` /
> `mapDuckWelfareRubric`). Se ADR 0151. Avbilder kildebelagte, kvalitative norske velferdsfakta →
> `wq_*`-delskårer som `welfare@1.0.0` konsumerer. Konservative, foreløpige rubrikker.

## Hva de gjør

Som verpehøne- (ADR 0041), melkeku- (ADR 0075), sau/geit- (ADR 0137) og gris/slaktekylling-rubrikkene
(ADR 0141) har vi ikke en ren dødelighetsprosent å forankre `wq_health` på (slik fiskerubrikken har).
Rubrikkene forankres derfor på verifiserbare KVALITATIVE norske velferdsfakta (Animalia «Kjøttets
tilstand», norsk dyrevelferdsregelverk), avbildet til de fem Welfare Quality-delskårene i `[0, 100]`:

```
mapTurkeyWelfareRubric({ dvpEnrolled? })
mapDuckWelfareRubric({ waterAccess? })
  → { formulaVersion, subscores: [{ unit, value, rationale }, …] }
```

Tallene er DETERMINISTISKE (prinsipp 9): kildedyret velger bare hvilken rubrikk som gjelder; rubrikken
produserer de samme `wq_*`-verdiene uavhengig av modell. Verdiene er konservative sjablonger som
kalibreres i review uten å endre `welfare@1.0.0`. Repo-eier (lege) godkjente forankringen 2026-07-02.

## Kalkun/slaktekalkun (`welfare-rubric-turkey@0.1.0`)

| Delskår | Drives av | Sjablong (default: med dyrevelferdsprogram) |
| --- | --- | --- |
| `wq_environment` | Høy tetthet innendørs; tetthetskrav knyttet til tråputehelse | 40 (35 +5 DVP) |
| `wq_health` | Program + lavt antibiotika; ~5 % dødelighet + stor hurtigvoksende fugl trekker ned | 50 (45 +5 DVP) |
| `wq_behaviour` | Store flokker + hurtigvoksende hybrid; noe støvbad/utforsking; ingen utegang | 35 (30 +5 DVP) |
| `wq_slaughter` | Transport + gassbedøving ved slakt | 45 |
| `wq_feeding` | Fôring i hovedsak ivaretatt | 55 |

**Anker:** eget dyrevelferdsprogram for slaktekalkun (obligatorisk for produsenter med >200 dyr siden
2017, forskrift om hold av høns og kalkun), daglig dødelighets-/tråputehelse-registrering, minst to
veterinærbesøk per år, lavt antibiotikaforbruk.
**Forbehold som trekker ned:** høyere dødelighet (~5 %) enn slaktekylling (~2,6–3,5 %), hurtigvoksende
og svært store fugler (beinhelse-belastning), høy dyretetthet innendørs, store flokker, ingen utegang
og gassbedøving ved slakt. Ligger som slaktekylling, men lavere på helse (50 vs. 55) pga. dødeligheten.

## And/andekjøtt (`welfare-rubric-duck@0.1.0`)

| Delskår | Drives av | Sjablong (default: uten badevann/utegang) |
| --- | --- | --- |
| `wq_environment` | Ingen tetthets-/artskrav; intensiv innendørs uten badevann | 28 / 42 med badevann/utegang |
| `wq_health` | God norsk fjørfehelse/lavt antibiotika, men intet velferdsprogram/overvåking | 40 |
| `wq_behaviour` | Vannfugl uten vann å svømme/bade i; ingen utegang | 22 / 40 med badevann/utegang |
| `wq_slaughter` | Transport + bedøving under generelt regelverk | 45 |
| `wq_feeding` | Fôring i hovedsak ivaretatt | 52 |

**Anker:** generelt god norsk fjørfehelse og lavt antibiotikaforbruk.
**Forbehold som trekker den bevisst LAVEST av fjørferubrikkene:** INGEN artsspesifikk forskrift og
INGET dyrevelferdsprogram for and (kun den generelle dyrevelferdsloven + produksjonsdyrforskriften –
ingen systematisk velferdsovervåking), ingen krav om vann å svømme/bade i (en vannfugl nektes en
fundamental naturlig atferd), ingen tetthetskrav, kort liv (slakt ~7 uker) og ingen utegang. Ingen
DVP-bonus (det finnes ikke noe program). En valgfri `waterAccess` løfter miljø/atferd der badevann/
utegang er dokumentert.

## Prinsipper (arvet fra ADR 0034)

- **Konservativ:** ingen delskår over 70 (foreløpige/forsiktige rubrikker); ved usikkerhet trekkes ned.
- **Forklarbar:** hver `wq_*`-verdi bærer en `rationale` og spores til rubrikkversjon + Animalia/regelverk.
- **Versjonert:** endring i sjablong bumper versjonen.

## Bruk i impact-laget

`@etisk-mat/impact` (`welfareEvidenceForSource(ingredientId, sourceAnimal)`) dispatcher `kalkun` til
turkey-rubrikken og `and` til duck-rubrikken. De produserte `wq_*`-`EvidenceItem`-ene har dimensjon
`welfare`, basis `absolute`, kilde = Animalia «Kjøttets tilstand» (`src-animalia-kjottets-tilstand`),
og lav confidence (0,3) – tidlige rubrikker.

## Gjenstår (mot 1.0.0)

- Kalibrering av sjablongene mot mer detaljerte velferdsindikatorer fra Animalia per dyreslag.
- Egne rubrikker for øvrige dyr uten rubrikk (f.eks. gås, vilt) – per i dag «Ikke vurdert» (ADR 0135).
</content>
