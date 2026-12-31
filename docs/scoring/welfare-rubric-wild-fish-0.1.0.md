# Velferdsrubrikk `welfare-rubric-wild-fish@0.1.0` (villfanget fisk)

> **Status:** Godkjent av repo-eier 31.12.2026 ([#1013](https://github.com/peohol/etisk-mat/issues/1013),
> ADR 20261231-gx7y). Implementert i `mapWildFishWelfareRubric` i `@etisk-mat/scoring`, og brukes av kildedyret
> `villfisk`.

Gjelder fisk som er fanget vill. Gjelder ikke oppdrettsfisk, skalldyr, blekksprut eller levendelagret fisk.

M = [Meld. St. 8 (2024–2025) Dyrevelferd](https://www.regjeringen.no/contentassets/c7a5163695754c3b948139760dd14b59/no/pdfs/stm202420250008000dddpdfs.pdf) (trykt side).
HI = [Havforskningsinstituttets innspill](https://www.regjeringen.no/contentassets/e539497b3bdb410da11a693bbbefb50a/havforskningsinstituttet.pdf).
MT = [Mattilsynets innspill om akvatiske dyr](https://www.regjeringen.no/contentassets/e539497b3bdb410da11a693bbbefb50a/mattilsynet-innspill-om-akvatiske-dyr.pdf).
Alle er lest 31.12.2026.

| Delskår | Vekt | Verdi | Begrunnelse |
| --- | --- | --- | --- |
| `wq_feeding` | 15 | 50 | Fisken finner maten selv. Ingen kilde om mat eller sult i havet, så hele tallet er skjønn. |
| `wq_environment` | 20 | 60 | Lever fritt i sitt naturlige miljø til den fanges (M 52, 183). Nivået er skjønn, omtrent som sau på utmark. |
| `wq_health` | 30 | 45 | Fangsten gir trengsel, utmattelse, trykkskader og andre skader (M 142–143, HI 6). Ingen tall for sykdom eller dødelighet i havet, så nesten hele tallet er skjønn. |
| `wq_behaviour` | 20 | 65 | Lever fritt til den fanges (M 52, 183). Nivået er skjønn. |
| `wq_slaughter` | 15 | 15 | Sjelden bedøvet (M 141, 183). Kvelning og temperatursjokk; fisk som lever om bord, dør av bløgging eller hodekapping (M 143). Fiske skjer «på måte som ikke ivaretar fiskevelferden» (MT 16). |

**Samlet: 48,25** = 7,5 + 12 + 13,5 + 13 + 2,25. Oppdrettslaks får 38,46. En uavhengig vurdering av de samme
kildene ga 50,0. De laveste tallene er brukt, fordi rubrikkene skal trekke ned ved usikkerhet.

## Unntak fra den strenge fiskemodellen

`welfare@1.0.0` setter manglende delskårer for fisk til 20. Fôring og helse mangler direkte kilde her, og ville gitt
samlet 36,25. Repo-eier har godkjent skjønnet over i stedet, fordi manglende målinger i havet ikke er tegn på dårlig
velferd. Fisk uten kildedyr får fortsatt den strenge modellen.

## Merknad til leseren

Slakt er under den kritiske grensen (20). Retten stoppes ikke, men skåren får merknaden «Villfanget fisk har levd
fritt, men blir sjelden bedøvet før den dør.» (ADR 20261231-gx7y).

## Usikkerhet

- Sikkerheten er 0,2, lavere enn for de andre dyrene.
- Avliving teller 15 %. En langsom død gir derfor lite utslag i den samlede skåren.
- Fangstmåte og art betyr noe, men kildene har ikke tall som skiller dem, og oppskriftene sier ikke hvordan fisken er
  fanget. Én vurdering brukes for all villfanget fisk.
- Kildene gjelder norske fiskerier. Importert fisk, som ofte lysing, kan være fanget på andre måter.
- Bifangst, skadet fisk som rømmer, og tapte redskaper er ikke med.
- Fagartikler om tid til død er ikke lest. De kan endre tallet for slakt.
