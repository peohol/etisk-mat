# Velferdsrubrikker `welfare-rubric-sheep@0.1.0` (sau/lam) og `welfare-rubric-goat@0.1.0` (geit)

> **Status:** Foreslått, implementert i `@etisk-mat/scoring` (`mapSheepWelfareRubric` /
> `mapGoatWelfareRubric`). Se ADR 0137. Avbilder kildebelagte, kvalitative norske velferdsfakta →
> `wq_*`-delskårer som `welfare@1.0.0` konsumerer. Konservative, foreløpige rubrikker.

## Hva de gjør

Som verpehøne- (ADR 0041) og melkeku-rubrikken (ADR 0075) har vi ikke en ren dødelighetsprosent å
forankre `wq_health` på (slik fiskerubrikken har). Rubrikkene forankres derfor på verifiserbare
KVALITATIVE norske velferdsfakta (Animalia «Kjøttets tilstand», norsk dyrevelferdsregelverk), avbildet
til de fem Welfare Quality-delskårene i `[0, 100]`:

```
mapSheepWelfareRubric({ outfieldGrazing?, dvpEnrolled? })
mapGoatWelfareRubric({ grazing?, dvpEnrolled? })
  → { formulaVersion, subscores: [{ unit, value, rationale }, …] }
```

Tallene er DETERMINISTISKE (prinsipp 9): kildedyret velger bare hvilken rubrikk som gjelder; rubrikken
produserer de samme `wq_*`-verdiene uavhengig av modell. Verdiene er konservative sjablonger som
kalibreres i review uten å endre `welfare@1.0.0`.

## Sau/lam (`welfare-rubric-sheep@0.1.0`)

`sau` og `lam` deler rubrikken: lam er ungdyr i samme driftssystem. Kildedyr-klassifiseringen skiller
dem likevel (lammekjøtt vs. fårekjøtt) for sporbarhet i `claim`.

| Delskår | Drives av | Sjablong (default: utmarksbeite + DVP) |
| --- | --- | --- |
| `wq_environment` | Utmarksbeite vs. oppstalling | 58 (+5 DVP) / 40 oppstallet |
| `wq_behaviour` | Naturlig atferd på utmark | 58 (+5 DVP) / 38 oppstallet |
| `wq_health` | God småfehelse, men rovvilttap/lammedødelighet/mindre tilsyn | 50 (+5 DVP) |
| `wq_slaughter` | Transport/bedøving regulert | 50 |
| `wq_feeding` | Beite + tilleggsfôr om vinteren | 58 |

**Anker:** omfattende utmarksbeite store deler av beitesesongen (sterk bevegelsesfrihet/naturlig
atferd), forskrift om hold av småfe, dyrevelferdsprogram for sau, god norsk småfehelse.
**Forbehold som trekker ned:** rovvilttap og lammedødelighet på utmark + mindre individtilsyn (derfor
ligger `wq_health` lavere enn for melkeku tross god grunnhelse).

## Geit (`welfare-rubric-goat@0.1.0`)

| Delskår | Drives av | Sjablong (default: beite + DVP) |
| --- | --- | --- |
| `wq_health` | «Friskere geiter»-saneringen → svært god geitehelse | 62 (+5 DVP) |
| `wq_environment` | Beite/utmarksbeite vs. oppstalling | 48 (+5 DVP) / 38 oppstallet |
| `wq_behaviour` | Beiting/browsing; tidlig kje-separasjon trekker ned | 48 (+5 DVP) / 35 oppstallet |
| `wq_slaughter` | Avliving av bukkekje trekker ned | 45 |
| `wq_feeding` | Beite + tilleggsfôr | 58 |

**Anker:** «Friskere geiter»-prosjektet (sanerte CAE, paratuberkulose og byllesjuke fra de aller fleste
norske melkegeitbesetninger → dokumentert, særnorsk velferdsløft), beite/utmarksbeite deler av året,
dyrevelferdsprogram. **Forbehold som trekker ned:** tidlig kje-separasjon i melkegeithold og avliving
av bukkekje – kjente velferds-/etikkbekymringer som `wq_*` bare delvis fanger (resten hører til
etikk-/forbeholdslaget, jf. hannkyllingdestruksjon for verpehøns og kalveuttak for melkeku).

## Prinsipper (arvet fra ADR 0034)

- **Konservativ:** ingen delskår over 70 (foreløpige/forsiktige rubrikker); ved usikkerhet trekkes ned.
- **Forklarbar:** hver `wq_*`-verdi bærer en `rationale` og spores til rubrikkversjon + Animalia/regelverk.
- **Versjonert:** endring i sjablong bumper versjonen.

## Bruk i impact-laget

`@etisk-mat/impact` (`welfareEvidenceForSource(ingredientId, sourceAnimal)`) dispatcher `sau`/`lam` til
sheep-rubrikken og `geit` til goat-rubrikken. De produserte `wq_*`-`EvidenceItem`-ene har dimensjon
`welfare`, basis `absolute`, kilde = Animalia «Kjøttets tilstand» (`src-animalia-kjottets-tilstand`),
og lav confidence (0,3) – tidlige rubrikker.

## Gjenstår (mot 1.0.0)

- Kalibrering av sjablongene mot mer detaljerte velferdsindikatorer fra Animalia per dyreslag.
- Eventuell separat lam-rubrikk hvis lammets kortere, mer beitebaserte liv skal skåres distinkt fra
  voksen sau.
- Egne rubrikker for gris og slaktekylling (per i dag «Ikke vurdert», ADR 0135).
