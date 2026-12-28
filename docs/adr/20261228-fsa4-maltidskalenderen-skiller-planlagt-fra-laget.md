# ADR 20261228-fsa4: Måltidskalenderen skiller planlagt fra laget

- Status: Vedtatt
- Dato: 2026-12-28
- Bygger på: [teknisk plan for måltidsplanlegging](../plans/maltidsplanlegging-teknisk.md), ADR 0047

## Kontekst

Peder bestilte leveranse 1, «Dagens middag», 28.12.2026: legg en rett på en dag, se den på forsiden, lag den og
registrer med ett trykk. Det gamle utkastet (#852) lagret en hel uke som ett dokument, og skilte ikke det som er
planlagt fra det som er laget.

## Beslutning

- **To tabeller.** `planned_dishes` er én rett til ett måltid én dag. `preparations` er at den er laget. Radene legges til
  og tas bort, men endres aldri. To enheter kan derfor ikke overskrive hverandre, og det trengs ingen versjonsnummer.
- **Databasen sikrer at gjentatte trykk ikke teller to ganger**, med en unik nøkkel per planlagt rett. En laget rett kan
  ikke fjernes før registreringen er angret. «Angre» gjelder akkurat den registreringen brukeren så, så en gammel side
  kan ikke ta bort en nyere.
- **Oppskriftsversjonen fryses når retten er laget** (`recipe_snapshots`). Historikken kan ikke gjenskapes i ettertid når
  priser, oppskrifter og formler er endret. Raden har ingen persondata, deles av alle og skrives bare av serveren.
- **Tilgang:** brukeren når bare egne rader, og koblingen mellom tabellene inkluderer eieren. En test krever at alle
  tabeller med `user_id` slettes sammen med kontoen. Den fant at `qr_login_requests` manglet, og det er rettet.
- **Bryter:** `feature_switches` slår kalenderen av uten utrulling. Dataene beholdes. Uten et sikkert ja er den av, også
  før tabellene finnes. Kontosletting stopper uten å slette noe til migreringen er kjørt, så den kjøres rett etter
  utrullingen.

  ```sql
  update feature_switches set enabled = false, updated_at = now() where name = 'meal_calendar';
  ```

- **Uten en planlagt rett er appen som før.** Veiledningen registrerer bare noe når retten ligger i kalenderen.

## Konsekvenser

Avvik fra datamodellen i planen, fordi hver leveranse bare skal lagre det den bruker:

- Måltidet er ikke en egen tabell. Lås og opphav kommer i leveransen som trenger dem.
- Porsjoner og spist mat lagres ikke ennå. Veiledningen viser oppskriftens egne mengder, så «to porsjoner» ville vært
  misvisende. Leveranse 2 innfører porsjoner, rester og matlaging utenom planen.
- Oppskriftsversjonen fryses når retten er ferdig, ikke når matlagingen starter. Endres oppskriften i mellomtiden,
  lagres den nye versjonen. Det er sjeldent og påvirker ikke det som vises i dag. Vurderes på nytt før tallene tas i bruk.
- `user_actions` trengs ikke. Å angre er å ta bort registreringen.
