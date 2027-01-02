# Fasit for hele måltider

Tre middager med standardtilbehøret fra [reglene for hele måltider](../../../plans/hele-maltider.md), regnet for hånd fra kildetallene 01.01.2027.
Tallene med kilde og utregning står i [`hele-maltider.json`](hele-maltider.json). Retten selv hentes fra rettens egen fasit, og tilbehøret legges til
per person. Kyllinggryten og frikadellene er regnet om 02.01.2027, da hvitvinen ble byttet med kyllingkraft og kalvekjøttet med kjøttdeig av storfe (#1148). Testen `apps/web/src/lib/whole-meal-fasit.test.ts` krever at appen får det samme.

| Måltid, per person | kcal | Protein | Klima (kg CO₂e) | Kroner | Dyrevelferd |
| --- | ---: | ---: | ---: | ---: | ---: |
| Italiensk kyllinggryte + 55 g tørr ris | 552,1 | 60,2 g | 3,07 | 60,51 | 71,3 |
| Frikadeller + 170 g poteter + 100 g kål | 541,1 | 33,3 g | 3,15 | 36,16 | 72,1 |
| Karrigryte med potet + 100 g erter | 501,6 | 14,7 g | 0,48 | 16,69 | 100 |

- **Protein i karrigryten:** 9,7584 × 4 ÷ 436,564 = 8,9 % av energien alene. Med erter 14,6584 × 4 ÷ 501,564 = 11,7 %, over grensen på 10 %.
- **Dyrevelferd regnes på nytt av hele måltidet,** aldri som gjennomsnitt av to ferdige skårer. Kyllinggryten alene får 58,2.
- Helse, miljø og etikk er ikke regnet for hånd her. De følger samme vei i appen som for vanlige oppskrifter, som har egen fasit.
- Endres fasiten til en av rettene, må måltidet regnes på nytt.
