# Arkitektur – oversikt

## Mål

En trygg, ryddig og utvidbar grunnmur. Datakontrakter er sentrale: domenemodellene i
`packages/domain` er kilde til sannhet, og alt annet bygger på dem.

## Monorepo

pnpm workspace med to apper og fem pakker:

```
apps/web        Next.js (App Router) – brukerflate
apps/worker     Plassholder for planlagte Inngest-workflows
packages/domain      Zod-domenemodeller + utledede typer + enheter
packages/scoring     Versjonerte skåringsfunksjoner (placeholder)
packages/validation  Validering mot domeneskjemaer (før lagring)
packages/repository  Lagringsuavhengig repository-lag (validerer før lagring)
packages/prompts     Versjonerte agent-prompter (kun tekst)
packages/ui          Delte presentasjonskomponenter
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

## Teknologivalg (planlagt stack)

- **Next.js + TypeScript (strict) + Tailwind** for web.
- **Zod** for datakontrakter og validering.
- **Supabase/Postgres** som planlagt backend (ikke koblet til i v1).
- **Inngest** som planlagt workflow-system (ikke koblet til i v1).
- **Vercel** som planlagt deployplattform.
- **GitHub Actions** for CI (lint, typecheck, test).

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
