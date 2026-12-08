# Kartlegging av agentpipeline, import, admin og datamodell (fase 1, 2026-12-08)

Leveranse for fase 1 i [moderniseringsplanen](../plans/modernisering-2026-12.md). Bygger på kode,
ADR-er, TODO, CI-historikk, Routine-oppsettet og faktisk innhold i DEV-databasen (lest 2026-12-08,
kun lesing). Tidligere kartlegging: [pipeline-admin-kartlegging.md](pipeline-admin-kartlegging.md)
(2026-06-26), som fortsatt er riktig om domenemodellen, men ikke om arbeidsformen.

## 1. Faktisk tilstand (med belegg)

| Område | Tilstand | Belegg |
|---|---|---|
| Innhold live | **3 publiserte oppskrifter** (Gresk salat, Speilegg, Tzatziki), 95 ingredienser, 1 800 bevisrader, 4 kilderegisterrader | `select … from recipes/ingredients/evidence_items/source_records` |
| Fil-køen i git | 29 kandidater: 22 `published`, 4 `needs_review`, 1 `blocked_on_ingredients`, 2 `rejected`; 11 åpne issue-filer | `data/pipeline/candidates/*.json` |
| Avvik git ↔ DB | 19 av 22 «publiserte» kandidater er bevisst ikke live etter katalognullstillingen (ADR 0156/0157); allowlist styrer hva som projiseres | `data/pipeline/live-catalog-allowlist.json` |
| Ventende admin-arbeid | 6 innsendte «fyll hull»-hint (+1 avvist), 4 oppskrifter `needs_review`, 11 åpne issue-filer, ingrediens-utkast til vurdering. De 2 `recipe_submissions` med status `queued` er allerede importert (#469, 3.7) og venter ikke | DB + fil-kø. Repo-eiers «32 saker» verifiseres og klassifiseres i Kunnskap-piloten |
| Agentkjøring | Én Routine, «Agent-kjøring (etisk-mat)»: **ingen tidsplan**, kun API-trigger fra admin-innsending (ADR 0155/0158). Modell `claude-opus-4-8` (utdatert). Siste kjøring 2026-07-08 | `list_triggers`, `git log` |
| Gjennomstrømning | 10 Routine-PR-er 2.–8. juli ga 3 live oppskrifter. Tilgangen på nytt innhold var liten (2 innsendinger, og katalogen ble nullstilt 3.7), så det egentlige belegget er omkjøringene: Gresk salat ble kjørt fire ganger og Tzatziki to ganger for å få inn små rettelser, fordi hver rettelse = Routine → PR → merge → seed → live | `git log --grep "Agent-kjøring (Routine)"` |
| Kunnskap delt mellom DB og git | Databasen har bare næringsbevis (`health`, 1 715 rader for 72 ingredienser). Miljø, dyrevelferd, pris og datalån ligger som **committede utvalgsfiler** (`packages/impact/src/fixtures/acquired-*.json`, `packages/public-data/src/kassalapp/fixtures/`) pluss DB-overlegg (`ingredient_welfare_sources`, `ingredient_data_borrows`, `ingredient_admin_evidence`) der «DB vinner over seed» | `evidence_items` gruppert på `dimension`; `find packages -path '*fixtures*'` |
| Agenters databasetilgang i dag | Prosjekttrådene har Supabase-connectoren med fri SQL mot det eneste miljøet. Det er bredere enn prinsippet om kontrollert skriving | connector-listen i økten |
| CI | Lint/typecheck/test/migrasjoner grønne. **Nattlig Playwright feiler hver natt**: 3 av 13 (forside, oppskriftsliste, søk) – ikke 17/17 | `e2e.yml`-kjøringer 3.–7.12 |
| Kodebase | 14 pakker, 2 apper, 188 ADR-er, 65 migrasjoner, TODO.md 1 592 linjer | `ls`, `wc` |

## 2. Slik virker dagens løype

1. **Inngang:** admin limer inn tekst (`/admin/recipes/new` → `recipe_submissions`), eller Wikibooks-
   crawleren (ADR 0086) skriver til `data/pipeline/inbox/`. Innsending kaller Routine-API-et.
2. **Routine** kloner repoet, kjører `pnpm pipeline intake-submissions` → `start` → status-løkke. Hvert
   KI-steg er et **fil-håndtrykk**: koden skriver `work/<id>/<steg>.prompt.md`, agenten skriver
   `<steg>.response.json`, `pipeline submit` validerer (Zod) og går videre. Deterministiske steg
   (acquire-gaps, evidence, score) kjøres av koden.
3. **Publiseringsgate** (ADR 0022/0161/0173) setter kandidaten til `published` eller `needs_review` med
   `ReviewIssue`-er (18 typer).
4. **Admin** svarer på issues (`review_resolutions` i DB) og godkjenner/forkaster; neste Routine-kjøring
   effektuerer svarene på fil-køen (`apply-review-issues`, `apply-recipe-reviews`).
5. **Resultatet committes** (fil-kø, fixturer, `*.generated.json`) i en `claude/`-PR. Etter merge
   projiserer `seed:published-corpus` til Supabase, og web leser oppskrifter live (ADR 0141–0143).
   Admin-flaten leser derimot fil-køen **slik den var ved bygging** (`pipeline-admin.ts`).
6. **«Fyll hull»** er en egen kø (`ingredient_gap_hints`): agenten velger bare en oppslagsnøkkel, koden
   henter tallet (Kassalapp/P&N/Matvaretabellen), forslaget bakes inn i
   `agent-gap-fill-suggestions.generated.json` og venter på admin.

## 3. Vurdering: behold, forbedre, erstatt, avvikle

**Behold (sterkt fundament, uendret):**
- Domenemodellen i `packages/domain` (Zod), `ReviewIssue`/`ReviewResolution`, provenans
  (`SourceMetadata`, `EvidenceItem`, `ProvenanceRun`, `AttributeProvenance`).
- Deterministiske bevislag og skåringsformler (`packages/scoring`, `impact`, `matvaretabellen`,
  `density`, `public-data`), mengde-kryssjekk (ADR 0101), publiseringsgaten og kildepolicyen.
- Repository-laget mot Supabase (`packages/repository`) – grunnlaget for agent-API-et.
- Redigering direkte på oppskrifts-/ingredienssidene (ADR 0152) som frivillig, enkel redigering.

**Forbedre:**
- Prompt-/regeltekstene i `packages/prompts` beholdes som **arbeidsinstruks og sjekkliste** for
  agentene, men ikke som tvungne, sekvensielle fil-håndtrykk.
- Gap-/dekningsberegningen (`apps/web/src/data/ingredient-gaps*.ts`) og visningsmodellene flyttes
  gradvis til en pakke slik at web og agent-API-et bruker samme kode (ingen duplikat).
- Utstyrsregler (ADR 0154, R8/R13) forenkles etter § 6.1 i planen (gruppert utstyrsliste, ikke krav om
  navngitte beholdere i hvert steg). Det er en faglig/produktendring som krever egen ADR.

**Erstatt:**
- **Git som innholdsdatabase og arbeidskø.** Versjonerte kildesnapshots (Matvaretabellen, P&N, FAO,
  SSB m.fl.) kan fortsatt ligge i git; det er referansedata, ikke innholdsbeslutninger. Det som
  flyttes er *beslutningene* (hvilken kilderad en ingrediens bruker, kildedyr, datalån, produktkobling,
  oppskriftsinnhold og arbeidsstatus). Fil-køen, PR per innholdsendring, `*.generated.json` og
  seed-projeksjonen gir to sannheter (ADR 0156), byggetidsdata i admin og dager fra rettelse til live.
  Erstattes av **Supabase som eneste sannhet for innhold og arbeidsstatus**, med skriving via
  validerte handlinger i agent-API-et (HTTP/CLI først, MCP deretter; ADR 0177). Ordinære innholdsleveranser trenger ingen PR.
- **Routine-løypa som eneste agentvei.** Erstattes av Kunnskap-prosjektets koordinator og parallelle
  tråder som jobber gjennom agent-API-et. Agenten tolker tekst selv; handlingene kjører de samme
  valideringene, deterministiske innhentingene, skåringen og publiseringsgaten.
- **Admin-køene** (`/admin/gaps`, `/admin/ingredients`, `/admin/pipeline/[id]`) som operativ arbeidskø.
  Erstattes av agentkøen i agent-API-et og en kort avklaringskø der bare reelle faglige/normative spørsmål havner.

**Avvikle (først når erstatningen er verifisert):**
- `intake-submissions`, `apply-review-issues`, `apply-recipe-reviews`, `sync:gap-fill-suggestions`,
  `sync:substitution-suggestions` og Routine-API-triggeren fra admin-innsending.
- Byggetidslesing av fil-køen i admin (`pipeline-admin.ts`) og de genererte forslagsfilene.
- Sovende spor uten plan om bruk revurderes enkeltvis (direkte Anthropic-adapter ADR 0050, Inngest-
  workflow-definisjoner, KI-bildegenerering ADR 0150). De koster vedlikehold, men slettes ikke i denne
  fasen.
- Fil-køen fryses som historisk provenans og testfixturer; den slettes ikke.

## 4. Konsekvenser for Peder

I dag er Peder både operatør (trigge kjøringer, svare på 18 typer review-spørsmål, godkjenne
ingrediens-utkast, slå sammen, godkjenne forslag) og produkteier. Målet er at han bare svarer på
avklaringer som faktisk krever faglig eller normativ vurdering, samlet og forklart, i Kunnskap-
prosjektet. Resten løser agentene selv innenfor de deterministiske portene.

## 5. Åpne punkter etter kartleggingen

- Verifisere «32 saker» og klassifisere dem (Kunnskap-pilot, plan § 2.3).
- Rotårsak for nattlig E2E (egen Dev-tråd).
- Erfaringer fra Nanomol/Antidep om MCP-hosting, kø og roller: [referanser](referanser-nanomol-antidep-2026-12.md), innarbeidet i ADR 0177.
- Ett miljø: DEV-prosjektet `etisk-mat-dev` er også det appen kjører mot. Før agentene får skrivetilgang
  i stor skala må sikkerhetskopi og gjenoppretting være verifisert (plan § 7).
