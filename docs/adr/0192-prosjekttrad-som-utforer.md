# ADR 0192: Prosjekttråd erstatter Routinen som utfører av fil-pipelinen

- Status: Akseptert
- Dato: 2026-12-11
- Relaterte: ADR 0053 (Routines som agent-kjøring), ADR 0155/0158 (hendelse-trigget kjøring),
  ADR 0177 (agentkø), ADR 0188 (nye oppskrifter som agentoppgave), moderniseringsplanen steg 6.

## Kontekst

Steg 6 i moderniseringsplanen ble avgjort 2026-12-10: Routinen «Agent-kjøring (etisk-mat)» beholdes
midlertidig som utfører av fil-pipelinen, og kan erstattes av en prosjekttråd når prosjektmiljøet har
nøklene og en prøverunde er minst like god. Repo-eier bestilte overgangen 2026-12-11.

Routinen ligger utenfor Claude-prosjektet. Kjøringene vises ikke for koordinatoren, den lagrede
prompten er en kopi som må limes inn for hånd ved hver endring, og modellen er låst til det som ble
valgt da den ble laget.

## Beslutning

1. **Utføreren er en planlagt oppgave i prosjektet «Etisk mat Dev»** («Oppskriftskjøring (utfører)»),
   som starter en ny prosjekttråd for hver kjøring. Tråden kjører i prosjektets skymiljø, som må ha
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `KASSALAPP_API_TOKEN` og nettverkstilgang til
   `*.supabase.co`, `www.matvaretabellen.no` og `kassal.app` (miljøet «Etisk mat»).
2. **Prompten bor i repoet.** Den lagrede prompten er én linje som peker til avsnittet
   «Utfører-prompt» i `docs/runbooks/routine-oppskriftsimport.md` på `main`. Arbeidsstegene er de
   samme som Routinen hadde, pluss regler for prosjekttråden: kort melding med PR-lenke, ingen
   melding når det ikke er noe å gjøre, og tråden løses til slutt.
3. **Samme bestillingsvei.** Nettappen og agent-API-et bestiller fortsatt kjøringer med
   `triggerPipelineRun` mot `ROUTINE_TRIGGER_URL`/`ROUTINE_TRIGGER_TOKEN`. Verdiene byttes til den nye
   oppgavens `/fire`-adresse og token. Ingen kodeendring, og kjøringslåsen (`recipe_rerun_requests`)
   virker som før. Tråder i prosjektet kan også starte en kjøring direkte.
4. **Kjørings-PR-er** kontrolleres og merges av kontrolltråden som før. Utføreren retter ikke kode og
   følger ikke opp egen PR; rød CI rettes med en egen utviklings-PR.
5. **Routinen slås av** (ikke slettes) når én kjøring fra den nye utføreren er verifisert. Den kan slås
   på igjen og pekes til i Vercel hvis noe går galt.

## Konsekvenser

- Kjøringene blir synlige tråder i prosjektet, og timesvakten ser dem.
- Endringer i arbeidsstegene krever bare en PR mot runbooken.
- Alle tråder i prosjektet får tilgang til Supabase-nøklene i miljøet. Det er akseptabelt fordi
  prosjektet bare jobber mot dev-databasen, som også nås via Supabase-connectoren.
- Oppsettet krever at repo-eier én gang velger miljøet for prosjektet og lager API-token for den nye
  oppgaven (se `docs/runbooks/prosjekt-utforer.md`).

## Første reelle bestilling (2026-12-26, #607)

Agentkøen bestilte en kjøring kl. 06:28:51 UTC. Utføreren startet en ny prosjekttråd tre sekunder senere og
leverte PR #670 med fire oppskrifter etter omtrent seks minutter, uten hjelp fra mennesker. PR-en ble
kontrollert og merget som vanlig. Den gamle Routinen har vært avslått siden 2026-12-11.
