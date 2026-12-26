# ADR 0140: Routine-fil-håndtrykk for de frakoblede forslags-workflowene (live modell-tilkobling)

- Status: Akseptert (repo-eier-beslutning 2026-06-30: spor A); gjelder nå bare kildedyr (ADR 20261226-14sp)
- Dato: 2026-06-30
- Relatert: ADR 0053 (Routines som kjøreflate, fil-håndtrykk), ADR 0050 (Anthropic-adapter, sovende),
  ADR 0138 (kildedyr-klassifisering), ADR 0124 (substitusjons-forslag), ADR 0030 (`ModelClient` + `runAgent`)

## Kontekst

Agent-laget er leverandør-frakoblet (ADR 0030): `runAgent` tar en injisert `ModelClient`, bygger en
versjonert prompt, kaller `generate()`, og validerer output mot et Zod-skjema. De frakoblede
forslags-workflowene `suggestWelfareSource` (ADR 0138) og `suggestSubstitutions` (ADR 0124) tok allerede
en injisert `ModelClient` – men hadde INGEN kjøreflate. `.run()` (Inngest) kaster fortsatt, og det fantes
ingen CLI/handshake-inngang, så de kunne i praksis ikke kjøre mot en modell.

Import-pipelinen løser nøyaktig samme problem via fil-håndtrykket i ADR 0053: en Claude Code-Routine
(på abonnement, INGEN API-nøkkel) er «modellen», og en CLI er kontrakten. Den direkte Anthropic-adapteren
(ADR 0050) er fortsatt sovende.

Repo-eier valgte **spor A (Routine-fil-håndtrykk)** framfor spor B (direkte API-adapter): konsistent med
dagens import-pipeline, ingen API-nøkkel, ingen ny kostnad, ingen Console-beslutning.

## Beslutning

En generell agent-CLI (`pnpm agent`, `apps/worker/src/scripts/agent.ts` +
`apps/worker/src/pipeline/agentSuggestCli.ts`) speiler import-pipelinens håndtrykk for de frakoblede
forslags-workflowene:

1. **`start`** bygger den EKSAKTE versjonerte prompten (fra `@etisk-mat/prompts`) og skriver den til
   `data/pipeline/agent/<workflow>/<key>/…prompt.md`, sammen med konteksten (`context.json`) den ble
   bygget fra.
2. **Routinen** leser prompt-fila og skriver svaret (KUN JSON) til `…response.json`.
3. **`submit`** mater svar-fila gjennom workflowen via en **ekko-`ModelClient`** (samme mønster som
   import-pipelinens `echoClient`). Dermed kjøres NØYAKTIG samme `runAgent`-validering, det bundne
   skjemaet (rett ingrediens/linje), og `ProvenanceRun`-byggingen som med en direkte API-klient.
   `modelRef` spores ærlig som `{ provider: "anthropic", name: "claude-code-routine" }`
   (overstyrbart med `PIPELINE_MODEL_NAME`).
4. **Ugyldige svar stopper kjøringen** med valideringsfeil i klartekst; Routinen retter svar-fila og
   kjører `submit` på nytt (trygt – ingenting er persistert).

### Kildedyr-klassifisering (suggestWelfareSource) – ende-til-ende

`pnpm agent welfare-source start --ingredient <id>` slår opp ingrediensens navn/kategori (Matvaretabellen
+ pipeline-utkast via ingrediens-porten) og skriver klassifiserings-prompten. `submit`:

- **entydig kildedyr** (`sourceAnimal ≠ null`): `buildWelfareSourceFromSuggestion` bygger en validert,
  sporbar `IngredientWelfareSource` (med `provenanceRunId`), og `runWelfareAcquire` persisterer
  klassifiseringen i `acquired-welfare-sources.json` – velferdstallene hentes deterministisk fra
  rubrikken (prinsipp 9). De norsk-spesifikke vaktene fra `acquire-welfare` (ADR 0075) gjelder:
  kjente ikke-norske meierivarer (`NON_NORWEGIAN_DAIRY_IDS`) avvises for melkeku, og allerede mappede
  ingredienser hoppes over.
- **«usikker»** (`sourceAnimal = null`): auto-innhentes ALDRI. Ingrediensen forblir «Ikke vurdert»
  (ADR 0135) og går til admin-review (`missing_welfare`).

### Substitusjons-forslag (suggestSubstitutions)

Samme håndtrykk: `start --input <ctx.json> --key <key>` validerer konteksten og skriver prompten;
`submit` validerer modell-svaret (bundet til oppskriftens linjer + korpuset) og lagrer det validerte
forslaget som et artefakt. Oppskrift→kontekst-sammenstillingen og review-/DB-persistensen er fortsatt en
senere orkestrator-slice (TODO Fase 7) – håndtrykket gjør bare at workflowen kan kjøre mot modellen nå.

## Konsekvenser

- De frakoblede forslags-workflowene kan kjøres i dag, uten API-nøkkel og uten ny fakturering;
  kostnaden er abonnementsforbruk i Routinen (samme som import-pipelinen).
- Garantiene er i kode (validering, bundet skjema, provenance, trygg persistens), ikke avhengige av at
  Routinen «husker» dem. En «usikker» klassifisering kan aldri auto-feste feil velferdsdata.
- ADR 0050-adapteren beholdes uendret som sovende kapasitet: byttes ekko-klienten ut med
  `createAnthropicModelClient`, bortfaller håndtrykket uten endring i workflow/validering/provenance.
- Workflow-stubbene (`*.run()`) peker nå på `pnpm agent`-CLI-en i stedet for bare å kaste.

## Bevisst utsatt

- Oppskrift→kontekst-sammenstilling for substitusjoner + review-/DB-persistens (TODO Fase 7).
- DB/admin-redigering av kildedyr (speiler datalån ADR 0131).
- Inngest-trigger for automatiske kjøringer; til da kjøres workflowene via `pnpm agent`-håndtrykket.
