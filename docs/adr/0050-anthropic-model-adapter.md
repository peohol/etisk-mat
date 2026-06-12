# ADR 0050: Anthropic som modellleverandør + `AnthropicModelClient`-adapter i worker

- Status: Akseptert
- Dato: 2026-06-12
- Relatert: ADR 0030 (`ModelClient`-port + `runAgent`), `packages/prompts` (versjonerte prompter),
  `packages/agents` (frakoblet kjøringslag), CLAUDE.md (validering, provenance, ingen hemmeligheter
  i repoet)

## Kontekst

Agent-kjøringslaget (ADR 0030) ble bevisst bygget leverandør-frakoblet: en smal `ModelClient`-port,
`runAgent` som validerer all modell-output mot Zod-domeneskjemaer, og workflows i `apps/worker` som
tar en injisert klient. Det som manglet for at agentene skulle kunne kjøre på ordentlig var (1) et
leverandørvalg, (2) en API-nøkkel og (3) en liten adapter.

Repo-eier har nå besluttet (2026-06-12): **Anthropic (Claude) som modellleverandør**, med
**`claude-opus-4-8` som standardmodell** for agentene. Alternativene Claude Code i GitHub Actions og
Claude Agent SDK ble vurdert og valgt bort for plattform-agentene: våre agenter er rene
«prompt inn → JSON ut»-kall uten behov for verktøy/filtilgang, så et direkte API-kall er enklere,
billigere, mer forutsigbart og lettere å spore. (Claude Code fortsetter som utviklingsagent for
selve repoet – det er en annen rolle.)

## Beslutning

1. **Adapteren bor i `apps/worker`** (`src/modelClient/anthropicModelClient.ts`), slik ADR 0030 la
   opp til. `packages/agents` forblir leverandør-frakoblet (porten + stub), og web-appen får ingen
   avhengighet til Anthropic-SDK-en.
2. **Offisiell SDK:** `@anthropic-ai/sdk` (TypeScript). Ingen håndrullede HTTP-kall.
3. **Standardmodell `claude-opus-4-8`**, overstyrbar per miljø med `ANTHROPIC_MODEL` og per kall via
   `createAnthropicModelClient({ model })`. Den faktiske modell-id-en som svarer rapporteres tilbake
   som `ModelRef { provider: "anthropic", name: response.model }` og havner i `ProvenanceRun`
   (sporbart per kjøring, jf. prinsippet om versjonerte/sporbare beslutninger).
4. **Adaptiv tenking** (`thinking: { type: "adaptive" }`): modellen avgjør selv når/hvor mye den
   resonnerer. Maks output-tokens er 16 000 per kall (ikke-strømmende; rikelig for JSON-outputene).
5. **Feil er data:** avslag (`stop_reason=refusal`), avkuttet svar (`max_tokens`), tomt svar og
   transportfeil kastes fra adapteren – `runAgent` fanger dem og markerer kjøringen som `failed`.
   Ugyldig JSON/skjema gir som før `needs_review`. Ingen stille retries i v1.
6. **Transport-normalisering:** én omsluttende markdown-kodeblokk (```json … ```) strippes før
   teksten leveres til `runAgent`. Promptene krever rå JSON, men dette gjør kjøringene robuste uten
   å endre innhold. Ingen annen omskriving av modell-output.
7. **Nøkkelhåndtering:** `ANTHROPIC_API_KEY` leses kun fra miljø (lokal `.env` /GitHub-secret i
   miljøet `development`), logges aldri, og finnes aldri i repoet. Adapteren kaster en klar feil når
   nøkkelen mangler. Tester injiserer en `transport`-fake og gjør ingen nettverkskall – CI trenger
   ingen nøkkel.
8. **Røyktest:** `pnpm agent:smoke` (dry-run som standard; ett ekte kall krever
   `AGENT_SMOKE_RUN=true`) og en manuell GitHub Actions-workflow `agent-smoke.yml`
   (workflow_dispatch, `confirm_spend=JA`, preflight først, resultat i Step Summary). Røyktesten
   verifiserer tilkoblingen – `needs_review` regnes som grønt (modellen svarte; prompt-/skjemagapet
   er en kjent, separat oppgave).

## Konsekvenser

- Agent-workflowene (`standardizeRecipe`, `buildIngredient`, skeptiker, forklaringer, monitor,
  kanonisering, kildesøk) kan nå kjøres mot en ekte modell ved å injisere
  `createAnthropicModelClient()` – ingen endring i selve workflow-koden.
- Kostnad påløper per kall (Opus 4.8: $5/$25 per mill. input-/output-tokens; i størrelsesorden
  ~0,5 kr per oppskrift-standardisering). Alle kall skjer eksplisitt – ingenting kjører automatisk.
- CI forblir nettverksfri og nøkkelfri; kun de manuelle workflowene bruker nøkkelen.

## Bevisst utsatt (neste steg)

- **Skjemaberikede prompter:** dagens prompter beskriver ikke Recipe-/Ingredient-feltene konkret,
  så førstegangs kjøringer vil typisk ende i `needs_review`. Promptene må utvides (evt. med
  generert JSON-skjema) før agentene gir gyldig output stabilt.
- **Structured outputs** (`output_config.format` med JSON-skjema, garantert gyldig JSON): krever
  skjemagenerering fra Zod (zod v4 `toJSONSchema` eller SDK-hjelperen) og en liten port-utvidelse.
  Zod-validering i `runAgent` beholdes uansett (forsvar i dybden).
- **Retry-/kritikk-policy og confidence-rubrikk** for agenter: egen ADR når vi har sett ekte
  kjøringer (jf. ADR 0030).
- **Kostnads-/usage-sporing** (tokens per kjøring) i provenance-laget.
- **Inngest-trigger** for automatiske kjøringer; til da kjøres agentene manuelt/skriptet.
