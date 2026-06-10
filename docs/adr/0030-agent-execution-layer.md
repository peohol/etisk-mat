# ADR 0030: Frakoblet agent-kjøringslag (`ModelClient`-port + `runAgent`)

- Status: Akseptert
- Dato: 2026-06-09
- Relatert: `packages/prompts` (versjonerte prompter), `packages/validation` (validateOrThrow),
  `packages/domain` ProvenanceRun/AgentStep/AgentOutput, ADR 0027 (guided_step_generation), CLAUDE.md
  (ikke-forhandlelige prinsipper: validering, provenance, ingen ekstern tilkobling i v1)

## Kontekst

Vi har versjonerte agent-prompter (`packages/prompts`, bygger kun tekst) og domenetyper for
agent-provenance (`ProvenanceRun`, `AgentStep`, `AgentOutput`), men ingen kjørbar lim-logikk som
faktisk *kjører* en agent-omgang: bygge prompt → få modell-output → validere mot et domeneskjema →
spore resultatet. Vi vil ha denne plumbingen klar **før** vi kobler på en ekte modellleverandør, slik
at tilkoblingen senere blir en liten, isolert adapter – ikke en omskriving.

Samtidig er v1-rammene tydelige: **ingen tilkobling til modellleverandører ennå**, ingen nettverkskall,
ingen hemmeligheter i repoet, og **all agent-output valideres mot et Zod-skjema før lagring**.

## Beslutning

Innfør en ny pakke `@etisk-mat/agents` – et **modell-agnostisk, frakoblet** kjøringslag:

1. **`ModelClient`-port.** Et smalt grensesnitt `generate(request) → Promise<ModelResponse>`. Pakken
   inneholder INGEN implementasjon mot en leverandør. En ekte adapter (Anthropic/OpenAI/Vertex/…) lages
   senere i `apps/worker` når repo-eier har valgt leverandør og lagt inn API-nøkkel/hemmeligheter.
2. **`createStubModelClient`.** En helt frakoblet stub for tester og lokal utvikling – returnerer
   forhåndsdefinert tekst, kan simulere transportfeil.
3. **`runAgent`-orkestrator.** Kjører én omgang deterministisk og uten kasting: tar en *ferdig bygget*
   prompt (kalleren bruker `@etisk-mat/prompts`), sender den til den injiserte klienten, parser svaret
   som JSON og validerer mot et eksplisitt domeneskjema (`@etisk-mat/validation`). Resultatet pakkes i en
   validert `ProvenanceRun`:
   - gyldig output → `succeeded` (med `outputHash`), parset `data` returneres,
   - output finnes men er ugyldig (JSON-/skjemafeil) → `needs_review` (med `validationErrors`),
   - modell/transport feilet → `failed`.
   `inputHash`/`outputHash` settes deterministisk (FNV-1a, kun sporing – ikke krypto). Klokke og
   id-generator er injiserbare for reproduserbare tester.

### Bevisste avgrensninger (ikke policy i koden)

- **Confidence settes ikke av en innebygd policy.** Den oppgis av kalleren. Confidence-rubrikken
  (kildekvalitet × dekning × samsvar) er en åpen beslutning, jf. `docs/scoring/principles.md`.
- **Ingen retry/«self-critique»-løkke ennå.** Én omgang per kall. Feilhåndtering utover dette er en
  senere beslutning.
- **Ingen lagring.** `runAgent` produserer en `ProvenanceRun`; persistering hører hjemme i
  repository-laget. `AgentOutput.storedEntityIds` settes derfor ikke her.

## Hva repo-eier må bidra med senere (for å gå fra skjelett til ekte agenter)

1. **Velge modellleverandør** og legge inn API-nøkkel/hemmeligheter (kun via `.env`, aldri i repoet).
2. **Godkjenne kilder** (`SourceRecord` → `approved`) før agentene henter data – ingen fri crawling.
3. **Bestemme confidence-rubrikk** og feilhåndtering (retry/kritikk) som egne ADR-er.
4. **Inngest-tilkobling** for å kjøre arbeidsflytene i `apps/worker`.

Inntil da er laget fullt testbart og frakoblet, og bryter ingen v1-rammer.
