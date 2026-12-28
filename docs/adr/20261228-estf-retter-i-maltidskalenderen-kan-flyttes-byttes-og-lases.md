# ADR 20261228-estf: Retter i måltidskalenderen kan flyttes, byttes og låses

- Status: Vedtatt
- Dato: 2026-12-28
- Bygger på: [ADR 20261228-fsa4](20261228-fsa4-maltidskalenderen-skiller-planlagt-fra-laget.md),
  [teknisk plan for måltidsplanlegging](../plans/maltidsplanlegging-teknisk.md)

## Kontekst

Peder bestilte leveranse 2, «Hverdagen endrer seg», 28.12.2026. Første del er å flytte, bytte og låse en planlagt rett.
Til nå ble radene i `planned_dishes` aldri endret, og det var det som hindret to enheter i å overskrive hverandre.

## Beslutning

- **Raden endres, men bare fra det brukeren så.** Å flytte, bytte, låse og fjerne sier hvilken dag og oppskrift det
  gjaldt, i samme spørring som endringen. «Ferdig!» sier hvilken oppskrift som ble laget. Stemmer det ikke lenger,
  endres ingenting, og siden sier fra.
- **To retter bytter dag samlet eller ikke i det hele tatt** (`rearrange_planned_dishes`). Å angre er samme flytting
  baklengs.
- **Databasen håndhever reglene:** en laget rett endres ikke før registreringen er angret, og en låst rett verken flyttes
  eller byttes ut. Brukeren kan bare endre dag, oppskrift og lås, og bare på egne rader.
- **Lages en rett før den var planlagt, flyttes den til dagen den lages.** Ligger det én annen rett der, bytter de dag.
  Er den låst, laget, eller det er flere, blir den liggende. Appen spør ikke først, men viser hva som skjedde.
  «Angre» på samme skjerm tar tilbake både registreringen og flyttingen.
- **En rett som lages senere enn planlagt, blir liggende på dagen sin** med «Laget» og dagen. Å flytte den hadde fylt
  opp en dag som alt kan ha en plan.
- **Knappene ligger bak «Endre» i kalenderen.** Raden og forsiden er like enkle som før.

## Konsekvenser

- Angres registreringen senere, fra kalenderen eller forsiden, blir retten liggende på den nye dagen.
- Flyttingen og registreringen er to steg. Faller nettet ut mellom dem, er retten flyttet uten å være registrert, og et
  nytt trykk på «Ferdig!» registrerer den. Kvitteringen forteller da ikke om flyttingen.
- Migreringen er bakoverkompatibel, men den nye koden trenger den. Til den er kjørt, er kalenderen utilgjengelig og
  resten av appen som før. Den kjøres derfor rett etter sammenslåing.
