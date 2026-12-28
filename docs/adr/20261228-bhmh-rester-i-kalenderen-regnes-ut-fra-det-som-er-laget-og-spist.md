# ADR 20261228-bhmh: Rester i kalenderen regnes ut fra det som er laget og spist

- Status: Vedtatt
- Dato: 2026-12-28
- Bygger på: [ADR 20261228-estf](20261228-estf-retter-i-maltidskalenderen-kan-flyttes-byttes-og-lases.md),
  [regelen for rester](../product/holdbarhet-og-oppbevaring.md),
  [teknisk plan for måltidsplanlegging](../plans/maltidsplanlegging-teknisk.md)

## Kontekst

Andre del av leveranse 2, «Hverdagen endrer seg»: brukeren skal kunne lage seks porsjoner på søndag, spise tre og ta tre
på onsdag. Det er én matlaging og to måltider, også når tallene rettes eller registreringen angres.

## Beslutning

- **Antall rester lagres ikke.** Det er det som er laget, minus det som er spist samme dag, minus det som er spist eller
  kastet senere (`leftover_uses`). Er ett av tallene ukjent, er restene ukjente, og appen påstår ingenting.
- **Rester på en dag er en egen rad i kalenderen som peker på retten** (`leftovers_of`). Den kan ikke registreres som
  laget, bytter ikke dag med andre retter, og følger med når retten byttes ut eller fjernes.
- **Planen og det som skjedde, står hver for seg.** Registreringen starter med planens tall, som databasen selv leser
  med retten låst. Brukeren kan rette dem på kvitteringen eller i kalenderen. Angres registreringen, gjelder planen igjen. Er det i mellomtiden lagt flere
  rester på dager enn planen rommer, tar planen over tallene fra registreringen.
- **Databasen håndhever regnestykket:** det kan aldri spises, kastes eller legges på dager mer enn det er laget.
  Porsjonene og alle dagene lagres samlet og bare hvis de er slik brukeren så dem (`set_dish_portions`).
- **Holdbarheten følger Peders vedtak 27.12.2026.** Restene kan legges på de fire neste dagene. På dag 3 og 4 står det
  at maten må være kjølt raskt og ha stått kaldt. Senere foreslås de ikke. Appen lover ikke at maten er trygg, sier ikke
  at man kan lukte seg frem, og foreslår aldri å lage ekstra for å få rester.
- **Matlagingsmodusen regner om «finn frem»-lista** når det er valgt et annet antall porsjoner. Mengder som står i
  teksten til et steg, regnes ikke om, og siden sier det.
- **Alt er valgfritt.** Uten et trykk på «Porsjoner og rester» er kalenderen og matlagingen som før.

## Konsekvenser

- Flyttes retten, blir restene liggende. Passer ikke dagen lenger, står det på raden.
- Angres en matlaging, forsvinner registreringene av restene med den.
- Migreringen er bakoverkompatibel, men den nye koden trenger den, som for forrige del. Den kjøres rett etter
  sammenslåing.
