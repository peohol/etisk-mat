# Arkitektur – oversikt

## Mål

En trygg, ryddig og utvidbar grunnmur. Datakontrakter er sentrale: domenemodellene i
`packages/domain` er kilde til sannhet, og alt annet bygger på dem.

## Monorepo

pnpm workspace med to apper og ti pakker:

```
apps/web        Next.js (App Router) – brukerflate
apps/worker     Agent-workflows, pipeline-CLI (ADR 0053) og modelladapter; Inngest ikke koblet til
packages/domain          Zod-domenemodeller + utledede typer + enheter
packages/example-data    Eksempeloppskrifter/-ingredienser (fjernes når ekte data tar over)
packages/scoring         Skåring: masselag, faktabaserte aggregeringer, heuristiske skårer, publiserbarhetsgate
packages/validation      Validering mot domeneskjemaer (før lagring)
packages/repository      Lagringsuavhengig repository-lag (validerer før lagring)
packages/matvaretabellen Kontrollert Matvaretabellen-testimport (snapshot-fixture + mapping)
packages/sources         Kilderegisteret: SourceRecord-data + vurderinger, delt av web og worker (ADR 0055)
packages/prompts         Versjonerte agent-prompter (kun tekst)
packages/agents          Frakoblet agent-kjøringslag: ModelClient-port + runAgent
packages/ui              Delte presentasjonskomponenter
```

Interne pakker eksporterer TypeScript-kilde (`./src/index.ts`). Web-appen kompilerer dem
via `transpilePackages`. Dette unngår et eget byggesteg i v1 og holder oppsettet enkelt.

## Planlagt dataflyt

Flyten under er **planlagt**; kun datakontraktene og placeholder-logikken finnes i v1.

```
Godkjent kilde
   -> (agent) standardisering til nb-NO + kanoniske enheter   [prompts]
   -> validering mot Recipe/Ingredient-skjema                 [validation + domain]
   -> lagring via repository-lag (validerer før skriving)     [repository; Supabase/Postgres planlagt]
   -> (agent) innhenting av EvidenceItem med kilde            [prompts]
   -> versjonert, forklarbar skåring fra grunndata            [scoring]
   -> visning                                                 [web + ui]
```

Orkestrering er tenkt kjørt som Inngest-workflows i `apps/worker`.

## Sporbarhet: kilde- og pipeline-provenance

Vi skiller mellom to former for provenance:

- **Kilde-provenance** (`SourceRecord`, `SourceMetadata`, `EvidenceItem`): hvor data kommer
  fra. `SourceRecord` er kilderegisteret med godkjenningsstatus; `SourceMetadata` peker til
  det via `sourceRecordId` og bærer snapshot-spesifikke felter.
- **Pipeline-provenance** (`ProvenanceRun`, `AgentStep`, `AgentOutput`,
  `PromptVersionRef`, `ModelRef`, `InputSnapshotRef`): hvilken agent/prosess som
  produserte, tolket eller transformerte data.
- **Attributt-provenance** (`AttributeProvenance`): kilde/bevis og confidence for
  ETT enkeltattributt (f.eks. `gramPerPiece`, tetthet, næringsverdi, pris).

En `ProvenanceRun` representerer én kjøring (f.eks. standardisering eller skåring) med
type, status, hvem som startet den (`human`/`agent`/`system`), prompt-/modellreferanse,
input-/output-hash, kilder og bevis som inngikk, confidence og feil/advarsler. En kjøring
kan bestå av `AgentStep`-delsteg (uthenting, oversettelse, enhetskonvertering, validering,
skåring, kritikk) og produsere `AgentOutput`, som først kan markeres som lagret når det er
validert.

Modellene er rene datakontrakter i v1: ingen database og ingen modell-API. Å knytte en
`provenanceRunId` inn i `Recipe`/`Ingredient`/`Score` er et senere steg (se `TODO.md`).

## Skåring og publiserbarhet (status i `packages/scoring`)

Skåringspakken har nå flere lag med ulik modenhet og betydning – det er viktig å holde dem fra
hverandre:

1. **Forklarbart masselag** (`mass.ts`): gjør en oppskriftslinjes kanoniske mengde (g/ml) om til masse
   i gram (`ml`→`g` via `densityGramPerMl`). `resolveRecipeMassLines` er den delte byggesteinen for alt
   som vekter etter masse. Kaster ikke; uløste linjer bærer årsak.
2. **Faktabaserte per-porsjon-aggregeringer** (IKKE skårer): konkrete mengder per porsjon, summert fra
   `EvidenceItem` og vektet etter masse, delt på `servings`:
   - `estimateRecipeNutrientsPerServing` – næring (gram-makroer: fiber/protein/fett/karbohydrat/salt/sukker/mettet fett).
   - `estimateRecipeEnvironmentPerServing` – miljø (`kg_co2e`/`l_water`/`m2_land`).
   - `estimateRecipePricePerServing` – kostnad (NOK).
   Disse har ingen normalisert 0–100-verdi og ingen `Score`; de gir faktatall med dekning og `caveats`.
3. **Heuristiske skårer** (foreløpige, ikke validerte): `healthScore` (`health@0.2.0`, ingrediensnivå)
   og `recipeHealthScore` (`health-recipe@0.2.1`, massevektet oppskrift). Øvrige dimensjoner
   (`environment`/`welfare`/`ethics`) har kun tydelig merkede placeholder-skårer. Detaljer i
   `docs/scoring/principles.md`.

**Publiserbarhetsgate (provenance/kilde).** Før faktatall kan vises som *reelle* (ikke `isExampleData`)
må de være sporbare. Rene, ikke-håndhevende sjekker (ADR 0022):

- `assessMassProvenanceCoverage` – har hvert masse-faktatall (`densityGramPerMl`/`gramPerPiece`/
  eksplisitt `stk`-`canonicalQuantity`) både verdi og en value-konsistent `AttributeProvenance`?
- `assessEvidenceSourceApproval` – kommer bevisverdiene fra en *godkjent* kilde for dimensjonen
  (`approved` + `allowedUse = full`)?
- `assessRecipePublishability` – komponerer de to (inkl. kildene bak masse-provenance) til ett
  `publishable`-svar.

Dette er **provenance-/kildegaten**, og er forskjellig fra **livssyklusporten** (`status` /
`isExampleData`, håndhevet i domeneskjemaet). Begge må passeres før reell publisering. Skåringsfunksjonene
selv er provenance-agnostiske (de beregner alltid på tilgjengelige data); gaten er det et senere
publiseringslag bruker for å avgjøre hva som kan vises som reelt.

**Kildevurdering.** Den menneskelige beslutningen bak gaten (er en kilde god nok / rettighetsmessig
brukbar?) har en praktisk flyt: policy i `docs/source-policy/source-approval-policy.md` og en
fixture/admin-dev-visning på `/admin/sources` (data i `apps/web/src/data/sources.ts`). Review-metadata
(reviewer, dato, caveats, confidence, geografi, lisensnotater) ligger i et admin-lag (`SourceAssessment`),
ikke i domenet. **Matvaretabellen er menneskelig godkjent for `nutrition`** (`approved + full`; se
`docs/source-policy/reviews/matvaretabellen.md`); øvrige reelle kilder er ikke godkjent. En **liten,
kontrollert testimport** av fem ingredienser fra Matvaretabellen ligger i pakken
`@etisk-mat/matvaretabellen` (`packages/matvaretabellen/`): statisk snapshot-fixture + mapping til
`Ingredient`/`EvidenceItem`/`AttributeProvenance`, status `needs_review`. Den kan reviewes på en
intern admin/dev-side, **`/admin/matvaretabellen-import`** (se ADR 0023). Importen kan skrives gjennom
repository-laget via `persistMatvaretabellenImport` og spores som én `ProvenanceRun` av den generelle
typen **`source_import`** (ADR 0024). Den er **verifisert skrevet gjennom de EKTE Supabase-repositoryene
mot en ephemeral Postgres** (ADR 0025: `pg`-backede stores → samme RPC/skjema, `postgres`-superbruker
speiler service-role; fixture-id-er remappet til deterministiske UUID-er; egen CI-jobb gated på
`DATABASE_URL`). Migrasjonene kan kjøres mot et dev-prosjekt via en **guarded manuell migrerings-workflow**
(`pnpm migrate:supabase:development` / `.github/workflows/migrate-supabase-development.yml`,
`workflow_dispatch`, standard dry-run, blokkert mot produksjon; DDL via en ekte Postgres-tilkobling siden
service-role ikke kan kjøre DDL via PostgREST) – den **må kjøres før** seed (runbook
`docs/runbooks/migrate-supabase-development.md`). En **guarded dev-seed** (`pnpm seed:matvaretabellen:test`,
standard dry-run, eksplisitt opt-in, blokkert mot produksjon) er forberedt for en senere manuell kjøring mot
et dev-prosjekt – både fra terminal og fra en **manuell GitHub Actions-workflow** (`workflow_dispatch`, aldri
automatisk, dry-run som default, med Step Summary) – se runbook i `docs/runbooks/seed-matvaretabellen-dev.md`. Det er ingen
fullimport, ingen crawling, ingen **live**
Supabase/Inngest og ingen live API-avhengighet i runtime; API-et ble kun brukt én gang for å lage
snapshotet.

## Teknologivalg (planlagt stack)

- **Next.js + TypeScript (strict) + Tailwind** for web.
- **Zod** for datakontrakter og validering.
- **Supabase/Postgres** som planlagt backend (ikke koblet til i v1).
- **Inngest** som planlagt workflow-system (ikke koblet til i v1).
- **Vercel** som planlagt deployplattform.
- **GitHub Actions** for CI: risikobasert utvalg av lint, typecheck, test, databasejobb og bygg per PR, full regresjonstest hver natt (ADR 20261212-d125).

## Grenser og invarianter

- Domenemodeller endres kun i `packages/domain`.
- Ingen lagring uten validering mot et domeneskjema.
- Ingen publisering uten `SourceMetadata`.
- Reell datainnhenting krever en `SourceRecord` med `approvalStatus = approved`.
- Skåringsformler er versjonerte; oppskriftsskår beregnes fra grunndata.
- Visningsenheter: `g`, `ml`, `ts`, `ss`, `stk`; intern beregning på kanoniske enheter (g/ml). Mengdekonsistens valideres der et deterministisk grunnlag finnes.
- ID-er: `Id` er bred (UUID i produksjon, lesbare id-er i fixtures); bruk `ProductionId`/`Uuid` der kun UUID skal godtas.
- Tallbevis (`EvidenceItem.value`) krever `valueUnit` (kontrollert vokabular) og `valueBasis`.

## Bevisst utelatt i v1

Database-/Supabase-tilkobling, auth, faktisk Inngest-kjøring, datainnhenting, reelle
skåringsformler, søk, bilder og deploy-konfigurasjon. Se `TODO.md`. Persistensdesignet
(Postgres/Supabase) er beskrevet i `database-schema.md` og ADR 0011, men ingen database er
koblet til ennå.
