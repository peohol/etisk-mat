# ADR 20270101-y6fg: Retter i kalenderen kan dras til en annen dag

- Status: Vedtatt
- Dato: 2027-01-01
- Bygger på: [ADR 20261228-estf](20261228-estf-retter-i-maltidskalenderen-kan-flyttes-byttes-og-lases.md),
  [teknisk plan for måltidsplanlegging](../plans/maltidsplanlegging-teknisk.md) del 6

## Kontekst

Peder bestilte resten av planen fortløpende 01.01.2027. Leveranse 9 er å dra måltider mellom dager. Planen anbefalte
reglene fra [Smett](https://github.com/peohol/smett) oppå dnd-kits React-pakke, og at «Flytt til …» alltid finnes ved siden av.

## Beslutning

- **Å dra er et tillegg til «Flytt til en annen dag», med samme regel.** `moveToDay` i `packages/domain` avgjør om retten kan
  ligge på dagen, og om den bytter plass med retten der. Lista over dager og draingen spør den samme funksjonen, og deler
  visningen av endringer på handlelista, lagringen og «Angre».
- **dnd-kit brukes direkte, ikke Smett.** Retter har ingen rekkefølge innen en dag, så det er bare ett spørsmål: hvilken dag ble
  den sluppet på? Det Smett legger til, gjelder omsortering i lister (når to kort bytter plass, og hvor et kort lander mellom andre). Smett
  ligger heller ikke på npm og måtte endres for å kunne installeres. Smett bygger på dnd-kit, så et bytte senere er
  lite arbeid hvis kalenderen får sortering.
- **Man drar i et håndtak.** Resten av raden er lenker og knapper, og på mobil ruller siden som før når fingeren er utenfor håndtaket.
- **Håndtaket er skjult for tastatur og skjermleser.** De bruker «Endre», som gjør det samme uten at man må styre et kort over skjermen.
- **Retten blir liggende der den ble sluppet mens det lagres.** Går det ikke, eller brukeren angrer seg når handlelista vises, går
  den tilbake.

## Konsekvenser

- Man kan bare dra til dagene som vises. Til en annen uke brukes «Flytt til en annen dag».
- Kalenderen blir tyngre å laste. De andre sidene er som før.
- Prøvd i Chromium med mus og finger. Safari og ekte telefon er ikke prøvd.
