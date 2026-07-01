# Velferdsrubrikker `welfare-rubric-pig@0.1.0` (gris/svin) og `welfare-rubric-broiler@0.1.0` (slaktekylling)

> **Status:** Foreslått, implementert i `@etisk-mat/scoring` (`mapPigWelfareRubric` /
> `mapBroilerWelfareRubric`). Se ADR 0141. Avbilder kildebelagte, kvalitative norske velferdsfakta →
> `wq_*`-delskårer som `welfare@1.0.0` konsumerer. Konservative, foreløpige rubrikker.

## Hva de gjør

Som verpehøne- (ADR 0041), melkeku- (ADR 0075) og sau/geit-rubrikkene (ADR 0137) har vi ikke en ren
dødelighetsprosent å forankre `wq_health` på (slik fiskerubrikken har). Rubrikkene forankres derfor på
verifiserbare KVALITATIVE norske velferdsfakta (Animalia «Kjøttets tilstand», norsk dyrevelferds-
regelverk), avbildet til de fem Welfare Quality-delskårene i `[0, 100]`:

```
mapPigWelfareRubric({ outdoorAccess?, dvpEnrolled? })
mapBroilerWelfareRubric({ slowerGrowingBreed?, dvpEnrolled? })
  → { formulaVersion, subscores: [{ unit, value, rationale }, …] }
```

Tallene er DETERMINISTISKE (prinsipp 9): kildedyret velger bare hvilken rubrikk som gjelder; rubrikken
produserer de samme `wq_*`-verdiene uavhengig av modell. Verdiene er konservative sjablonger som
kalibreres i review uten å endre `welfare@1.0.0`. Repo-eier (lege) godkjente forankringen 2026-07-01.

## Gris/svin (`welfare-rubric-pig@0.1.0`)

| Delskår | Drives av | Sjablong (default: intensiv innendørs + DVP) |
| --- | --- | --- |
| `wq_health` | God svinehelse/lavt antibiotika; spedgristap trekker ned | 60 (55 +5 DVP) |
| `wq_environment` | Løsdrift purke + rotemateriale vs. utegang | 40 (35 +5 DVP) / 55 friland |
| `wq_behaviour` | Rotemateriale gir noe naturlig atferd; ingen utegang | 40 (35 +5 DVP) / 55 friland |
| `wq_slaughter` | Transport/CO2-bedøving regulert | 48 |
| `wq_feeding` | Fôring i hovedsak ivaretatt | 55 |

**Anker:** dyrevelferdsprogram for svin (forskriftsfestet 2020), forbud mot rutinemessig halekupering,
krav om løsdrift for purker + rotemateriale/strø, svært god norsk svinehelse med svært lavt
antibiotikaforbruk (ingen salmonella).
**Forbehold som trekker ned:** intensiv innendørs oppstalling uten beite/utegang (derfor lavere miljø/
atferd enn sau/geit), spedgristap (smågrisdødelighet før avvenning) og CO2-bedøving ved slakt.

## Slaktekylling/broiler (`welfare-rubric-broiler@0.1.0`)

| Delskår | Drives av | Sjablong (default: hurtigvoksende hybrid + DVP) |
| --- | --- | --- |
| `wq_environment` | Høy tetthet innendørs; tetthetskrav knyttet til tråputehelse | 40 (35 +5 DVP) |
| `wq_health` | Lav dødelighet (velferdsløft); hybrid-beinhelse trekker ned | 55 (50 +5 DVP) / 63 saktevoksende |
| `wq_behaviour` | Store flokker + hurtigvoksende hybrider begrenser atferd | 35 (30 +5 DVP) / 47 saktevoksende |
| `wq_slaughter` | Transport + gassbedøving ved slakt | 45 |
| `wq_feeding` | Fôring i hovedsak ivaretatt | 55 |

**Anker:** dyrevelferdsprogram for slaktekylling (2013, obligatorisk over 25 kg/m²), daglig dødelighets-
registrering og tråputehelse-scoring (fotråte), lav dødelighet (~2,6 % i 2019 – svært god vs. Europa/
Nord-Amerika), lavt antibiotikaforbruk (narasin utfaset 2016).
**Forbehold som trekker ned:** raskt voksende hybrider (beinhelse/hjerte-kar-belastning), svært korte
liv (~30 dager), høy dyretetthet innendørs, store flokker, ingen utgang og gassbedøving ved slakt.
Ligger lavest på atferd av landdyr-rubrikkene.

## Prinsipper (arvet fra ADR 0034)

- **Konservativ:** ingen delskår over 70 (foreløpige/forsiktige rubrikker); ved usikkerhet trekkes ned.
- **Forklarbar:** hver `wq_*`-verdi bærer en `rationale` og spores til rubrikkversjon + Animalia/regelverk.
- **Versjonert:** endring i sjablong bumper versjonen.

## Bruk i impact-laget

`@etisk-mat/impact` (`welfareEvidenceForSource(ingredientId, sourceAnimal)`) dispatcher `gris` til
pig-rubrikken og `slaktekylling` til broiler-rubrikken. De produserte `wq_*`-`EvidenceItem`-ene har
dimensjon `welfare`, basis `absolute`, kilde = Animalia «Kjøttets tilstand» (`src-animalia-kjottets-
tilstand`), og lav confidence (0,3) – tidlige rubrikker.

## Gjenstår (mot 1.0.0)

- Kalibrering av sjablongene mot mer detaljerte velferdsindikatorer fra Animalia per dyreslag.
- Egne rubrikker for øvrige dyr uten rubrikk (f.eks. kalkun, and) – per i dag «Ikke vurdert» (ADR 0135).
</content>
