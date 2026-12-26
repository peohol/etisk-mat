# Velferdsrubrikk `welfare-rubric-beef@0.1.0` (storfe til kjøtt)

> **Status:** Godkjent av repo-eier 26.12.2026 (avklaring `d828e5ce`, ADR 20261226-rch8). Implementert i
> `mapBeefWelfareRubric` i `@etisk-mat/scoring`, og brukes av kildedyret `storfe`.

Rubrikken avbilder norske velferdsfakta til de fem delskårene `welfare@1.0.0` bruker. Den gjelder bare kjøtt.
Melk og meieri bruker `welfare-rubric-cattle@0.1.0`.

KT = Animalia, [Kjøttets tilstand 2026](https://animalia.no/assets/craft-cloud-uploads/documents/Kjottets-tilstand/kjottets-tilstand-26-v2.pdf)
(trykt side). V = Mattilsynets
[veileder om hold av storfe](https://www.mattilsynet.no/dyr/produksjonsdyr/storfe/veileder-om-hold-av-storfe)
(kapittel, lest 26.12.2026).

| Delskår | Vekt | Verdi | Begrunnelse |
| --- | --- | --- | --- |
| `wq_feeding` | 15 | 55 | Storfe trenger mye grovfôr (V 1.3). Få og små melkemåltider i bøtte er utilstrekkelig for kalver (V 5.3). Ingen kilde om fôringen av okser, derfor lavere enn melkeku. |
| `wq_environment` | 20 | 45 (40 + 5) | Okser over seks måneder kan stå på drenerende gulv (V 15.2), og fullspaltebinger brukes til ungdyr (V 11.3). Liggeplass er det vanligste avviket, ca. 2,5 % av besøkene (KT 94, avlest i figur). |
| `wq_health` | 30 | 60 (55 + 5) | Lite smittsom sykdom (KT 60). I spesialisert kjøttproduksjon er kalvetapet ca. 7,4 % inkludert dødfødte, fram til 180 dager, og ca. 6,4 % har kalvingsvansker (KT 62–63, avlest i figur). |
| `wq_behaviour` | 20 | 45 (40 + 5) | Ukastrerte okser over seks måneder er unntatt beitekravet. Kyr, kviger og kastrater er ikke (V 17.2). |
| `wq_slaughter` | 15 | 50 | 0,002 % døde under transport i 2025 (KT 104). All bedøving er med boltpistol (KT 106–107). |

De fem poengene gjelder dyrevelferdsprogrammet: 98,4 % av storfebesetningene var godkjent per 31.12.2025 (KT 93).

**Samlet: 51,75** = 8,25 + 9 + 18 + 9 + 7,5. Til sammenligning: melkeku 58,5, sau og lam 57,9, gris 49,45 og
slaktekylling 46,5. En uavhengig vurdering av de samme kildene ga 53,1. De laveste tallene er brukt, fordi
rubrikkene skal trekke ned ved usikkerhet.

## Usikkerhet

- Sikkerheten er 0,3. Miljø og atferd er skjønn: kildene sier hva som er tillatt for okser, ikke hvor mange som
  står på spalter eller aldri er ute.
- Kalvetapet for melk (ca. 4,3 %) og kjøtt (ca. 7,4 %) er definert ulikt og kan ikke sammenlignes direkte.
