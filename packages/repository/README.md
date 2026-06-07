# @etisk-mat/repository

Lagringsuavhengig repository-lag.

## Hvorfor

Et ikke-forhandlelig prinsipp er at **all data valideres mot domeneskjema før
lagring**. Dette laget håndhever det teknisk: `save` og `upsert` tar `unknown` og
kjører domeneskjemaet (Zod) via `@etisk-mat/validation` før noe lagres.

## Hva v1 inneholder

- `Repository<T>` – generisk, lagringsuavhengig grensesnitt.
- `InMemoryRepository` – implementasjon for test og lokal utvikling.
- Feilklasser: `RepositoryError`, `RepositoryValidationError`, `EntityNotFoundError`,
  `DuplicateEntityError`.
- Policy-/kontrakt-typer for produksjonslagring (ingen Supabase-avhengighet):
  `ProductionRepositoryPolicy`, `ReferenceValidationPolicy`, `RepositoryContext`,
  `ProductionRepositoryOptions`, og hjelperen `idMeetsPolicy`.

## Bruk

```ts
import { InMemoryRepository } from "@etisk-mat/repository";
import { Recipe } from "@etisk-mat/domain";

const recipes = new InMemoryRepository(Recipe, { name: "Recipe" });
await recipes.save(ukjentData); // validerer mot Recipe-skjemaet før lagring
```

## Supabase (Fase 8B-1: kun SourceRecord)

`SupabaseSourceRecordRepository` er første Supabase-backede repository, avgrenset til
kilderegisteret (`source_records`). Det følger `Repository<T>`-kontrakten og:

- validerer `unknown` mot SourceRecord-skjemaet (Zod) før skriving,
- håndhever ID-policy (`idMeetsPolicy` + `DEFAULT_PRODUCTION_POLICY`): produksjon krever UUID,
- skriver/leser via en tynn `SourceRecordRowStore`-port og returnerer validerte domenetyper.

```ts
import { SupabaseSourceRecordRepository, createSupabaseServerClient } from "@etisk-mat/repository";

// KUN server-side. createSupabaseServerClient() krever env (se .env.example).
const repo = SupabaseSourceRecordRepository.fromSupabaseClient(createSupabaseServerClient());
await repo.save(ukjentData); // validerer + krever UUID før lagring
```

Klienten bruker service-role og skal **aldri** brukes i browser/klientkode. Migrasjonen for
`source_records` ligger i `supabase/migrations/` (kjøres manuelt – se `supabase/README.md`).
Repository-logikken testes uten ekte Supabase via en injisert `SourceRecordRowStore`.

## Supabase (Fase 8B-2A: SourceSnapshot + EvidenceItem)

`SupabaseSourceSnapshotRepository` (tabell `source_snapshots`) og
`SupabaseEvidenceItemRepository` (tabell `evidence_items`) følger samme kontrakt som
SourceRecord-repoet (valider → krev UUID → returner domenetype), og i tillegg:

- EvidenceItem normaliserer det innebygde `source` til `source_snapshot_id`; kilden
  rekonstrueres ved lesing fra `source_snapshots`.
- Referansesjekk ved lagring via en smal `ReferenceChecker`-port: det lagrede snapshotet
  (`source.id`) må finnes, og dets persisterte `source_record_id` må være `approved` (validert
  mot det lagrede snapshotet, ikke det innebygde source-objektet).

Flyt: lagre snapshot først, deretter bevis. Testet uten ekte Supabase via injiserte porter.

## Supabase (Fase 8B-2B: Ingredient + IngredientAlias)

`SupabaseIngredientRepository` (tabell `ingredients` + koblingstabell `ingredient_evidence`)
og `SupabaseIngredientAliasRepository` (tabell `ingredient_aliases`) følger samme kontrakt
(valider → krev UUID → returner domenetype), og i tillegg:

- Ingredient behandles som ett aggregat: `evidenceIds` lagres/les via `ingredient_evidence`.
  UUID-policy håndheves på `id` og hver `evidenceId` før DB. Supabase-skriving er **atomisk**
  via transaksjonelle RPC-funksjoner; `evidenceIds` behandles som et sett (dedupliseres).
- IngredientAlias normaliserer valgfri `source` til `source_snapshot_id`; kilden rekonstrueres
  fra `source_snapshots` ved lesing. `listByIngredient` henter alias for én ingrediens.

## Supabase (Fase 8B-2C-i: Recipe)

`SupabaseRecipeRepository` (tabell `recipes` + `recipe_ingredients`) følger samme kontrakt og:

- Oppskriften lagres **atomisk** (oppskriftsrad + linjer) via transaksjonell RPC; linjerekkefølge
  bevares med `position`. Kilden normaliseres til `source_snapshot_id` og rekonstrueres ved lesing.
- UUID-policy på `id`, `source.id` og hver linjes `ingredientId`; approval valideres mot det
  lagrede snapshotet. `scores` persisteres ikke her (egen fase).

## Supabase (Fase 8B-2C-ii-a: ProvenanceRun)

`SupabaseProvenanceRunRepository` lagrer hele pipeline-provenance-aggregatet (run + steps +
outputs + kilde-/bevis-referanser) **atomisk** via transaksjonell RPC:

- `steps`/`outputs` normaliseres til `agent_steps`/`agent_outputs`; `sourceIds`/`evidenceIds` til
  join-tabeller. `storedEntityIds` lagres som `uuid[]` (polymorf).
- UUID-policy på `run.id`, hver `step.id`, `sourceIds`, `evidenceIds` og `storedEntityIds`.
  Zod-invariantene (succeeded ⇒ outputHash; output lagret ⇒ validated) håndheves før DB.
  Steg-rekkefølge bevares.

## Supabase (Fase 8B-2C-ii-b: Score)

`SupabaseScoreRepository` lagrer skårer via `ScoreRecord` (`{ id, score, provenanceRunId? }`),
siden domenets `Score` ikke har egen id (se ADR 0017). UUID-policy på `id`/`subjectId`/
`provenanceRunId`; `provenanceRunId` sjekkes mot eksisterende kjøring via den delte
`ProvenanceRunReferenceChecker` (se Fase 9B-2A); `subjectId` er polymorf (kun UUID-format).
Én tabell – ingen RPC.

## Supabase (Fase 8B-2C-ii-c: AttributeProvenance)

`SupabaseAttributeProvenanceRepository` (tabell `attribute_provenance` + koblingstabellene
`attribute_provenance_evidence` / `attribute_provenance_sources`) følger samme kontrakt og:

- `evidenceIds`/`sourceIds` normaliseres til koblingstabeller (FK mot `evidence_items` /
  `source_snapshots`) og behandles som sett (dedupliseres). Domenets `id` brukes direkte –
  ingen `*Record`-innpakning (se ADR 0018).
- UUID-policy på `id`, `subjectId`, hver `evidenceId`, hver `sourceId` og (hvis satt)
  `provenanceRunId` før DB. `AttributeReferenceChecker` (som utvider den delte
  `ProvenanceRunReferenceChecker` med `evidenceExists`/`sourceSnapshotExists`) sjekker at hver
  referanse finnes.
- Zod-refinen «minst ett bevis eller én kilde» håndheves før DB. Skriving er **atomisk** via
  transaksjonell RPC (`insert_attribute_provenance` / `upsert_attribute_provenance`).

## Supabase (Fase 8B-2C-ii-d: provenanceRunId på produserte entiteter)

`Ingredient`, `Recipe` og `EvidenceItem` fikk et **valgfritt** `provenanceRunId` (se ADR 0019),
slik at produserte entiteter kan spores til kjøringen som lagde dem – uten å bli obligatorisk ennå:

- Mapping kobler `provenanceRunId` ↔ `provenance_run_id` (nullable kolonne på `ingredients`,
  `recipes`, `evidence_items`). Ingrediens-/oppskrift-RPC-ene er oppdatert til å sette kolonnen.
- Repositoryene håndhever UUID-policy på `provenanceRunId` (når satt) før DB og sjekker at
  kjøringen finnes via en liten, delt `ProvenanceRunReferenceChecker` (`provenanceRunExists`).
  `undefined` er fortsatt tillatt. Eksisterende kontrakter/read-id-guards er uendret.

## Supabase (Fase 9B-2A: én delt provenance-referansesjekk)

Alle repositoryer som trenger «finnes denne `ProvenanceRun`?» bruker nå den samme porten
`ProvenanceRunReferenceChecker` (`createSupabaseProvenanceRunReferenceChecker`). Den tidligere
`ScoreReferenceChecker` er fjernet (Score bruker den delte porten), og `AttributeReferenceChecker`
**utvider** nå den delte porten i stedet for å gjenta `provenanceRunExists`. Ren opprydding – ingen
endring i hvilke referanser som sjekkes eller i øvrig repository-semantikk.

## Referansepolicy (Fase 9B-2B)

Repositoryene har en **harmonisert** kontrakt for referanse-eksistens (se ADR 0020). `save`/`upsert`
følger: `validate → UUID-policy → referanse-pre-sjekk → DB`. En referanse pre-sjekkes når den er
eksplisitt i domenet, når det gir en mer brukbar/deterministisk feil, eller når den ikke kan være en
enkel hard FK (polymorf). **DB-FK er fortsatt det autoritative sikkerhetsnettet** – pre-sjekken gir
bare en lesbar `RepositoryError` før DB-kallet.

Pre-sjekkene bruker små, enkeltansvarlige porter (interface segregation) i `referenceChecker.ts`
pluss den delte `ProvenanceRunReferenceChecker`: `SourceRecordReferenceChecker`,
`SourceSnapshotReferenceChecker`, `EvidenceReferenceChecker`, `IngredientReferenceChecker`. Hvert
repository tar inn akkurat de(n) porten(e) det trenger.

Hva som pre-sjekkes per repository:

- **SourceSnapshot:** `sourceRecordId` finnes (eksistens, ikke approval).
- **EvidenceItem:** snapshot finnes + `approved`; `provenanceRunId`.
- **Ingredient:** hver `evidenceId`; `provenanceRunId`.
- **IngredientAlias:** `source` (snapshot finnes).
- **Recipe:** snapshot finnes + `approved`; hver `ingredientId`; `provenanceRunId`.
- **Score:** `provenanceRunId` (`subjectId` polymorf – kun format).
- **ProvenanceRun:** hver `sourceId` (snapshot); hver `evidenceId` (`storedEntityIds` polymorf – kun format).
- **AttributeProvenance:** hver `evidenceId`; hver `sourceId`; `provenanceRunId` (`subjectId` polymorf).

## Status og avgrensninger

Supabase er integrert KUN for `source_records` (Fase 8B-1), server-side, uten tilkobling i
repoet og uten hemmeligheter. Ingen klient-writes, ingen auth, ingen RLS-policyer utover
trygg default (RLS på, server-only), ingen Inngest. Se ADR 0005, 0011 og 0012.
