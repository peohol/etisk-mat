# ADR 0067: Realisering av ingrediens-review-beslutninger på korpuset

- Status: Akseptert (punktet om å slette avgjørelsen etter en sammenslåing er endret av ADR 20261226-z9zq)
- Dato: 2026-06-13
- Relatert: ADR 0066 (admin-reviewkø, skrive-path), ADR 0062 (review-beslutnings-persistens),
  ADR 0056 (kanonisering → create_new-utkast), ADR 0053 (fil-kø + `pnpm pipeline`)

## Kontekst

Admin-køen (ADR 0066) lar et menneske godkjenne / slå sammen / avvise ingrediens-utkast, og
beslutningene lagres i Supabase. Men beslutningene gjorde ennå ingenting med selve dataene: utkastene
ble liggende i fil-køen og oppskriftene pekte fortsatt på dem. Løkka manglet sitt siste ledd – å
REALISERE beslutningene på korpuset.

## Beslutning

### 1. En egen CLI-jobb (`pnpm pipeline apply-reviews`)

Realiseringen leser «fasit» fra Supabase og endrer fil-køen, så den hører hjemme i pipeline-CLI-en
(ADR 0053), ikke i web-appen (Vercels filsystem er read-only i runtime). Jobben kjøres lokalt / av
Routinen og leverer endringene som en PR – samme modell som resten av importen. `--dry-run` viser
planen uten å skrive.

### 2. Ren planlegger + tynt I/O-lag

`planReviewApplication` er en REN funksjon: den tar utkast-id-ene, oppskriftenes ingrediens-
referanser, beslutningene og det kanoniske korpuset, og regner ut hva som skal skje – uten filsystem
eller nettverk (fullt enhetstestet). CLI-laget (`handleApplyReviews`) gjør Supabase-lesingen og fil-
skrivingen. Beslutningskilden er injiserbar, så jobben kan testes ende-til-ende uten Supabase.

### 3. Semantikk per beslutning

- **approved_new:** utkastet beholdes som en ny kanonisk ingrediens (ingen filendring – det ligger
  allerede i `ingredients/` og inngår i `listCanonical`).
- **matched_existing:** oppskriftslinjer som peker på utkastet, pekes om til match-målet, og utkastet
  slettes (sammenslått). Ugyldig/ukjent match-mål (ikke i korpuset) hoppes over med advarsel.
- **rejected:** utkastet slettes. Oppskrifter som fortsatt refererer det, FLAGGES (advarsel) i stedet
  for at en avvist ingrediens stilltiende forsvinner fra en oppskrift – den må rettes manuelt.

Beslutninger for id-er som ikke lenger er aktive utkast (allerede anvendt/fjernet) hoppes over, så
jobben er idempotent.

### 3b. Anvendte vedtak KONSUMERES

Når et `matched_existing`/`rejected`-vedtak anvendes, slettes utkastet – og da SLETTES også vedtaks-
raden i Supabase. Grunn: `create_new` gjenbruker deterministiske id-er (`ing-<slug>`), så en senere
oppskrift kan lage et NYTT utkast med samme id. Lot vi det gamle vedtaket ligge, ville det nye utkastet
arvet det og blitt auto-slått-sammen/-avvist uten ny review (Codex P2, PR #161). Konsumering gjør
operasjonen one-shot: et gjenbrukt id starter på nytt i køen. `approved_new` beholdes (det holder det
fortsatt eksisterende utkastet ute av køen). En audit-logg / `appliedAt`-markør kan erstatte sletting
senere hvis vi vil bevare historikk.

### 4. Match-mål = det kanoniske korpuset

Gyldige sammenslåingsmål er Matvaretabellen-importen – nøyaktig samme liste som admin-UI-et tilbyr i
nedtrekket (ADR 0066). En match utenfor dette avvises (advarsel), så et inkonsistent valg aldri skriver
en ugyldig referanse.

## Konsekvenser

- Admins klikk i reviewkøen får nå reell effekt: sammenslåing flytter en oppskrift over på en
  kildebelagt ingrediens (med masse/ernæringsbevis), som hever skår/confidence ved re-prosessering.
- **Avgrensninger / neste:**
  - Jobben oppdaterer oppskriftsutkastene i `recipes/` (det importerbare lageret), men ikke de
    transiente arbeidskopiene i `work/<kandidat>/`. Berørte kandidater bør re-prosesseres
    (kanonisering → bevis → skåring) for å reflektere sammenslåingen – foreløpig en manuell re-kjøring
    (oppdateringsagent-territorium).
  - `rejected` rydder ikke automatisk opp i oppskrifter som bruker ingrediensen (flagges).
  - Worker-pakken fikk dermed `@etisk-mat/repository` + `@supabase/supabase-js` som avhengigheter;
    Supabase-klienten kobles først til når jobben faktisk kjøres (lat).
