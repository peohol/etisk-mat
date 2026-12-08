# Runbook: Agent-API og agentkø (ADR 0177)

For agenttråder i Claude Code Projects og for Dev. Repo-eier trenger ikke denne siden.

## Hva det er

Én lukket handlingsliste (`packages/agent-api`) som agentene bruker til å lese innhold og jobbe i
agentkøen. Den kjører som `POST /api/agent` i web-appen (Vercel) og brukes fra trådene med CLI-en:

```bash
pnpm kall describe                                  # handlingene nøkkelen din har, med skjema
pnpm kall overview                                  # rolle, kø og innhold i tall
pnpm kall search '{"query":"feta"}'                 # søk før du oppretter noe
pnpm kall get_ingredient '{"ingredient":"feta"}'    # bevis per dimensjon
pnpm kall claim_task '{"kinds":["fill_gap"]}'        # ta én oppgave med leie (15 min)
pnpm kall heartbeat_task '{"taskId":"…","claimToken":"…"}'
pnpm kall release_task '{"taskId":"…","claimToken":"…","reason":"could_not_complete","note":"Prøvde …"}'
pnpm kall complete_task '{"taskId":"…","claimToken":"…","result":{"summary":"…","attempts":[],"references":[]}}'
```

Nøkkelen leses fra `ETISK_MAT_AGENT_KEY` eller fila i `ETISK_MAT_AGENT_KEY_FILE` (standard:
`/mnt/project-files/.hemmelig/etisk-mat-agent.nokkel`). Adressen kan overstyres med
`ETISK_MAT_AGENT_URL`. Nøkkelen skal aldri skrives ut, committes eller limes inn i en melding.

## Regler som håndheves i kode/database

- Rollen følger nøkkelen (`les`, `kunnskap`, `kontroll`, `koordinator`), aldri forespørselen.
- Ukjente felt avvises. Køavvisninger (`stale_claim`, `lease_expired` …) er tilstand med forklaring.
- Én aktiv oppgave per gjenstand og type; uttak med `FOR UPDATE SKIP LOCKED`; nytt håndtak per uttak.
- `could_not_complete` teller mot maks forsøk (standard 3) og blokkerer deretter; `blocked` betyr at
  oppgaven venter på avklaring.
- Alle kall logges i `agent_task_events` (append-only), uten nøkler eller kildetekst.

## Utstede en nøkkel (krever repo-eiers ja)

```bash
pnpm --filter @etisk-mat/agent-api run ny-nokkel -- --label "Kunnskap" --role kunnskap \
  --fil /mnt/project-files/.hemmelig/etisk-mat-agent.nokkel
```

Nøkkelen skrives bare til fila (rettigheter 600). SQL-en som skrives ut inneholder kun hashen og legges
i en migrasjon, slik at utstedelsen er sporbar. Trekk tilbake ved å sette `revoked_at`.

## Nettverk (CLI)

Trådenes miljø må kunne nå web-appens domene. Er det blokkert av miljøets nettverksregler, feiler
`pnpm kall` med en proxy-feil; da må domenet legges til i miljøets tillatelsesliste, eller trådene
bruke MCP-endepunktet når det er på plass (plan steg 5).

## MCP (for Claude-connectorer og andre MCP-klienter)

Samme handlinger finnes som MCP-verktøy (uten tilstand, JSON-svar):

- `POST /api/mcp` med `Authorization: Bearer <nøkkel>`, eller
- `POST /api/mcp/<nøkkel>` for klienter som bare tar imot en adresse (egendefinert connector i
  Claude). Adressen er da en hemmelighet: den gir samme tilgang som nøkkelen. Den kan havne i
  serverens forespørselslogger, så bruk en egen nøkkel per connector og trekk den tilbake
  (`revoked_at`) ved mistanke om lekkasje.

Støttet: `initialize`, `ping`, `tools/list` (bare verktøyene rollen har) og `tools/call`. En avvisning
(ugyldig input, feil rolle, utdatert håndtak) kommer som verktøyresultat med `isError: true` og en
forklaring, slik at agenten kan rette seg. Mangler nøkkelen, eller er den ukjent eller trukket tilbake,
svarer endepunktet HTTP 401 (`WWW-Authenticate: Bearer`) på alle metoder, også `initialize`, så en
connector med feil nøkkel feiler med en gang i stedet for å se ut til å virke. Connectorer når endepunktet uavhengig av miljøets
nettverksregler, så dette er den anbefalte veien fra Claude Code Projects.
