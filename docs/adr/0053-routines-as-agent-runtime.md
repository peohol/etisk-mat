# ADR 0053: Claude Code Routines som kjøreflate for pipelinen (fil-håndtrykk, ingen API-nøkkel)

- Status: Akseptert (repo-eier-beslutning 2026-06-12)
- Dato: 2026-06-12
- Relatert: ADR 0050 (Anthropic-adapter), ADR 0052 (agentpipeline), `apps/worker/src/pipeline/`,
  `docs/runbooks/routine-oppskriftsimport.md`

## Kontekst

ADR 0050 etablerte en direkte API-adapter (`createAnthropicModelClient`), men den krever en
API-nøkkel fra Anthropic Console med forhåndsbetaling (minimum 5 USD). Repo-eier har besluttet å
**ikke** opprette Console-konto nå: agentene skal kjøres via **Claude Code Routines** på det
eksisterende Claude-abonnementet, og Console er en eventuell senere oppgradering ved behov for
skala/frekvens.

Utfordringen: pipelinens arkitektur (ADR 0030/0052) er bygget rundt `ModelClient`-porten med
validering, låser og `ProvenanceRun` per steg – garantiene skal være identiske uansett hvordan
modellen kjøres.

## Beslutning

**Fil-håndtrykket:** en Routine (Claude Code i Anthropics sky, på abonnement) er «modellen», og
en CLI er kontrakten mellom Routinen og pipelinen:

1. **`pnpm pipeline start --inbox <fil>`** oppretter kandidaten, kjører det deterministiske
   forfilteret, og skriver den **eksakte versjonerte prompten** (fra `@etisk-mat/prompts`) til
   `data/pipeline/work/<id>/<steg>.prompt.md`.
2. **Routinen leser prompt-filen og skriver svaret** (kun JSON) til
   `work/<id>/<steg>.response.json`. Claude Code-økten følger prompt-filen som instruks – det er
   samme versjonerte prompt som API-adapteren ville sendt.
3. **`pnpm pipeline submit --candidate <id> --step <steg>`** mater svar-filen gjennom det
   ordinære workflow-steget via en **ekko-`ModelClient`** (svaret er «modellens» output). Dermed
   kjøres NØYAKTIG samme Zod-validering, provenance-/referanse-/dimensjonslåser, statusmaskin-
   håndheving og `ProvenanceRun`-bygging som med en direkte API-klient. `modelRef` spores ærlig
   som `{ provider: "anthropic", name: "claude-code-routine" }` (overstyrbart med
   `PIPELINE_MODEL_NAME`).
4. **Ugyldige svar stopper kandidaten i samme status** med valideringsfeil i klartekst; Routinen
   retter svar-filen og kjører `submit` på nytt (trygt – ingen delvis fremdrift).
5. **Tilstanden bor som JSON-filer i `data/pipeline/`** (fil-baserte porter på de samme
   steg-funksjonene som in-memory- og senere Supabase-porter bruker). Routinen committer alt til
   en `claude/`-gren og åpner PR – som er fase A-modellen fra ADR 0052: repo-eier reviewer hver
   import før noe går videre.

### Hvorfor ikke la Routinen redigere kandidat-filene direkte?

Da ville valideringen, låsene og provenance-sporet vært avhengig av at økten «husker» å gjøre
alt riktig. Med CLI-håndtrykket er garantiene i kode: Routinen kan bare levere et svar – aldri
flytte status, hoppe over validering eller skrive til arkivet selv.

## Konsekvenser

- Pipelinen kan kjøres i dag, uten API-nøkkel og uten ny fakturering; kostnaden er
  abonnementsforbruk i Routinen.
- API-adapteren (ADR 0050) beholdes uendret som sovende kapasitet: når/hvis Console tas i bruk,
  byttes ekko-klienten ut med `createAnthropicModelClient` og fil-håndtrykket bortfaller – uten
  endringer i steg, validering eller provenance.
- Begrensninger ved Routines-flaten aksepteres: minimum 1 times intervall, daglig kjøringstak,
  og at gjennomstrømningen deler abonnementskvoten med interaktive økter. Ved skala → Console.
- `data/pipeline/` blir en del av repoet (PR-basert review av hver import er et bevisst valg i
  fase A; flyttes til Supabase når vurderingshalvdelen og volumet krever det).

## Bevisst utsatt

- Routine for vurderingshalvdelen (samme håndtrykk når de stegene er bygget).
- Automatisk opprettelse av PR fra CLI-en (Routinen gjør commit/PR selv med vanlige verktøy).
- Supabase-porter for kandidatkøen (filene er sannheten i fase A).
