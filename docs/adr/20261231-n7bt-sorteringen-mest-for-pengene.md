# ADR 20261231-n7bt: Sorteringen Mest for pengene

- Status: Vedtatt (bestilt av Peder 31.12.2026)
- Dato: 2026-12-31
- Bygger på: [ADR 20261214-0rc7](20261214-0rc7-dekning-for-klima-og-pris-per-porsjon.md)

## Kontekst

«Etikk per krone» og «Helse per krone» delte en skår på prisen. Prisene varierer over 25 ganger mellom rettene og skårene bare to
ganger, så sorteringene ble i praksis «billigst først»: bruschetta, pannekaker og bananbrød lå blant de fire
øverste på «Etikk per krone».
Helse ble dessuten vektet for seg, selv om den inngår i etikkskåren.

## Beslutning

1. Én sortering, «Mest for pengene», erstatter begge. Den er et vektet geometrisk middel av etikkskåren og en prisskår
   som flater ut for billig mat: `value-for-money@1.0.0`, med etikk 80 %, P50 40 kr og k 2. Begrunnelse, simulering og
   regler: [value-for-money-1.0.0.md](../scoring/value-for-money-1.0.0.md).
2. Tallet er et sorteringstall. Det vises aldri, og derfor regnes og sorteres det uten avrunding.
3. En rett får bare verdi når alle ingredienser med oppgitt mengde har pris. Det er strengere enn regelen for å vise en
   pris (90 % av vekten), fordi en delsum ellers gir en fordel i rangeringen.
4. De gamle valgene finnes på kontoer og enheter, og kan komme fra åpne faner og KI-agenter. De leses som det nye valget
   (`currentSortKey` i `packages/domain`). Ingen databasemigrasjon er nødvendig, og valget lagres i ny form neste gang
   preferansene lagres.
5. Forsiden bruker samme sortering, men bare på hovedretter. Dipper og annet tilbehør koster lite per porsjon og ville
   ellers fylt de tre plassene.
6. «Miljø per krone» og «Dyrevelferd per krone» hadde samme svakhet og er også fjernet (Peders valg 31.12.2026). Lagrede
   valg av dem leses på samme måte.

## Konsekvenser

- Å ta ut flere sorteringer senere krever bare en linje i `RETIRED_SORT_KEYS`, så lagrede valg fortsatt virker.
- P50 er et kronebeløp og må vurderes på nytt når prisnivået endrer seg.
- Den som bare bryr seg om miljø eller dyrevelferd, kan ikke lenger veie det mot prisen. Begge inngår i etikkskåren.
