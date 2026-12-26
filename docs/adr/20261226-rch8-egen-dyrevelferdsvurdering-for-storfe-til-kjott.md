# ADR 20261226-rch8: Egen dyrevelferdsvurdering for storfe til kjøtt

- Status: Akseptert
- Dato: 2026-12-26
- Bygger på: ADR 0075 (melkeku), ADR 0136 (kildedyr), ADR 0141 og 0151 (øvrige kjøttslag)

## Kontekst

Storfe til kjøtt hadde ingen velferdsrubrikk, så retter med storfekjøtt manglet dyrevelferd
([#760](https://github.com/peohol/etisk-mat/issues/760)). Melkeku passer ikke: 51,4 % av kjøttvekten kommer
fra ung okse og okse, og ukastrerte okser over seks måneder er unntatt beitekravet.

## Beslutning

1. Storfekjøtt får rubrikken `welfare-rubric-beef@0.1.0` og kildedyret `storfe`. Delskårene er foreslått av
   Kunnskap, vurdert uavhengig av en annen agent og godkjent av repo-eier 26.12.2026 (avklaring `d828e5ce`):
   fôring 55, miljø 45, helse 60, atferd 45, slakt 50. Samlet 51,75. Grunnlaget står i
   [rubrikken](../scoring/welfare-rubric-beef-0.1.0.md).
2. Melk og meieri fra ku beholder `melkeku`. `melkeku` avvises for alt i kategorien kjøtt, og `storfe` avvises
   for alt annet enn kjøtt (`welfareAnimalRejection` i `packages/domain`).
3. Storfe er med i medianen en rett kan låne skår fra (ADR 20261226-vn22). Den går fra 47,975 til 49,45.
4. Navneregelen fra #761, som holdt hullet for storfekjøtt lukket til rubrikken fantes, er fjernet.

## Konsekvenser

- Hullet for storfekjøtt kan fylles i den vanlige flyten (`fill_gap` og uavhengig kontroll).
- Sikkerheten er 0,3, som for de andre kjøttslagene, så skåren vises som «Foreløpig».
- Vet vi senere hvor mange okser som står på spaltegulv eller aldri er ute, justeres miljø og atferd i en ny
  versjon av rubrikken.
