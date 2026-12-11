# Runbook: Sette opp agent-kjøring som Claude Code Routine (web)

> **Historisk (ADR 0192):** Utføreren er nå en planlagt oppgave i Claude-prosjektet «Etisk mat Dev»,
> ikke denne Routinen. Se [`prosjekt-utforer.md`](prosjekt-utforer.md). Teksten under beskriver
> det gamle oppsettet og hvordan det kan gjenopprettes ved behov.

Slik setter repo-eier opp agentene til å kjøre via **Claude Code Routines** på det eksisterende Claude-
abonnementet (ADR 0053), fra **web** (claude.ai/code) – ingen API-nøkkel, ingen desktop nødvendig.
Selve arbeidsprompten og hva hvert pipeline-steg gjør står i
[`routine-oppskriftsimport.md`](routine-oppskriftsimport.md).

> Routines er per 2026 en «research preview», så enkelte UI-etiketter kan endre seg. Avviker noe fra
> dette, bruk `/feedback` i Claude Code og si fra her, så oppdaterer vi runbooken.

## Anbefalt trigger-strategi

- **Schedule (basis):** kjør på fast tidsplan (f.eks. daglig). Minimum intervall er **1 time**, og hver
  routine har et daglig kjøringstak. Køen tømmes idempotent, så det gjør ingenting om en kjøring kommer
  litt senere.
- **API (umiddelbart):** legg til API-triggeren i tillegg. Da kan en kjøring startes på forespørsel ved
  en POST til routinens endepunkt – det er denne admin-knappen «Overlat til agentene nå» (Fase 4, ADR
  0132) senere kobles til, så en redigering som krever agent kan starte en kjøring med en gang.
- Du kan alltid trykke **Run now** manuelt for å teste.

GitHub-event-triggeren (på push/PR) trengs IKKE her – agentarbeidet trigges av admin-innsendinger i
Supabase, ikke av git-aktivitet.

## Steg for steg (web)

1. Gå til **https://claude.ai/code/routines** → **New routine**.
2. **Navn:** `Agent-kjøring (etisk-mat)`. **Modell:** nyeste Claude.
3. **Instruks (prompt):** lim inn arbeidsprompten fra
   [`routine-oppskriftsimport.md`](routine-oppskriftsimport.md#utfører-prompt).
4. **Repositories:** legg til `peohol/etisk-mat`. Klones fra default-grenen ved hver kjøring.
5. **Permissions:** la stå på standard – Claude kan kun pushe til `claude/`-grener. Det er nøyaktig det
   vi vil: Routinen committer til en `claude/`-gren og åpner PR du reviewer. IKKE skru på «Allow
   unrestricted branch pushes».
6. **Environment** (klikk sky-ikonet under instruks-boksen):
   - **Network access → Custom.** Huk av «Also include default list of common package managers» (så
     `pnpm install` virker), og legg til, én per linje:
     ```
     www.matvaretabellen.no
     *.supabase.co
     kassal.app
     ```
     - `www.matvaretabellen.no` = `acquire-gaps` og `gap-fill` (næring) henter næringsdata herfra (ADR 0073).
     - `*.supabase.co` = `intake-submissions`, `apply-recipe-reviews` og `gap-fill list` snakker med databasen.
     - `kassal.app` = `gap-fill` sitt pris-oppslag henter kr/kg herfra (ADR 0147). Utelates den, får
       pris-hull ingen kandidat (de andre dimensjonene virker likevel).
     - GitHub går alltid gjennom en egen sikker proxy – trenger ikke listes.
     - Valgfritt senere (pris/metodikk-oppdatering): `data.ssb.no`, `*.helsedirektoratet.no`.
   - **Environment variables** (`.env`-format, **ingen anførselstegn**):
     ```
     SUPABASE_URL=https://<ditt-prosjekt>.supabase.co
     SUPABASE_SERVICE_ROLE_KEY=<service_role-nøkkelen>
     KASSALAPP_API_TOKEN=<kassalapp-token>
     ```
     `service_role`-nøkkelen finner du i Supabase-dashbordet → **Project Settings → API → `service_role`**.
     `KASSALAPP_API_TOKEN` er gratis-tokenet fra <https://kassal.app> (kun for pris-hull; utelates den,
     hoppes pris-innhentingen best-effort over). ⚠️ Det finnes ennå ikke et eget «secrets»-lager – disse
     er synlige for alle som kan redigere miljøet. Greit for dette dev-prosjektet; ikke gjenbruk nøklene
     mot noe produksjon.
   - **Setup script** (valgfritt): hvis en kjøring feiler på at `pnpm` mangler, legg inn
     `#!/bin/bash` + `corepack enable`. Prøv først uten.
7. **Triggere:** legg til **Schedule** (daglig) og **API** (endepunkt + token genereres når routinen er
   lagret). Se trigger-strategien over.
8. **Connectors:** la **GitHub** stå (repo-tilgang/PR). Fjern andre connectors du ikke trenger.
9. **Notifications:** dokumentasjonen beskriver ikke eksplisitt en notifikasjons-seksjon i skjemaet.
   Finnes den i UI-et, skru på varsling ved **feil** som minimum.
10. **Lagre** → test med **Run now**, og sjekk at den åpner en `claude/`-PR (eller avslutter rent når det
    ikke er noe å gjøre).

## Hva routinen gjør (oversikt)

`intake-submissions` (admin-innsendinger fra Supabase → fil-innboks) → `start`/`run` (import-løypa) →
`apply-review-issues` (effektuer admins per-problem-resolusjoner + re-kø) → `apply-recipe-reviews`
(effektuer admins godkjenninger; web leser oppskrifter live fra DB, ADR 0141–0143 – kjør `sync:reference`
etter publisering og commit hvis fila endret seg, den regenererer ingrediens-katalogens id-indeks +
referansedata) → `agent gap-fill` (tøm «fyll hull»-køen admin sendte til agentene: kilde-oppslag +
deterministisk kandidat per manglende dimensjon, ADR 0147, → `sync:gap-fill-suggestions`) → commit + PR.
Detaljene og de ufravikelige reglene står i [`routine-oppskriftsimport.md`](routine-oppskriftsimport.md).

## Desktop vs. web

Du trenger ikke desktop. Web-Routines kjører i Anthropics sky uavhengig av om maskinen din er på, og
støtter alt over (tidsplan + API + GitHub-app, secrets, nettverks-allowlist). Desktop gir bare *lokale*
planlagte kjøringer på din egen maskin – ikke relevant her.
