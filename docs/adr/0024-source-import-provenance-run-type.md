# ADR 0024: Generell `source_import` ProvenanceRun-type for kontrollerte kildeimporter

- Status: Akseptert
- Dato: 2026-06-08

## Kontekst

Den kontrollerte Matvaretabellen-testimporten (ADR 0023) produserer `Ingredient`/`EvidenceItem`/
`AttributeProvenance`, men ble ikke sporet som én konkret kjøring. ProvenanceRun-modellen fantes
allerede (ADR 0004), men ble bevisst utsatt i repository-forberedelsen fordi:

- `ProvenanceRunType` hadde ingen åpenbart passende verdi (`ingredient_extraction` er nærmest, men
  importen er bredere enn ingrediensuthenting – den henter *sourcede faktatall* fra en godkjent kilde).
- `status: succeeded` krever `outputHash`.
- Entitetene hadde ikke `provenanceRunId` satt.

## Beslutning

**Legg til én GENERELL, kilde-agnostisk run-type `source_import`** i `ProvenanceRunType` (domene +
Supabase CHECK-migrasjon + verifikasjon i migrasjons-CI). Den dekker «importer et snapshot fra en
godkjent kilde → entiteter» for ALLE kilder. Kildespesifikk kontekst (hvilken kilde, antall, hasher)
ligger i `notes`/`inputHash`/`outputHash`, IKKE i typevokabularet. Vi la bevisst **ikke** til en
`matvaretabellen_import`-type.

**Bygging/kobling (rene funksjoner i `@etisk-mat/matvaretabellen`):**

- `buildMatvaretabellenImportProvenanceRun()` → en gyldig `source_import`-kjøring (`status: succeeded`,
  `createdBy: system`) med deterministisk `inputHash` (kildesnapshotet) og `outputHash` (sorterte
  id-er/snapshot-hasher/antall fra de produserte objektene, via `computeSnapshotHash`). Kjøringens
  `evidenceIds`/`sourceIds` holdes **tomme**: kjøringen skrives først, og Supabase-repoet
  referansesjekker disse mot eksisterende rader – populerte forover-referanser ville gitt en FK-syklus
  (run → bevis → run). Koblingen run↔entitet bæres av `provenanceRunId` på entitetene.
- `attachProvenanceRunToMatvaretabellenImport(import, runId)` → ny kopi (ingen mutasjon) der
  `provenanceRunId` er satt på `Ingredient`/`EvidenceItem`/`AttributeProvenance` (alle støtter feltet,
  ADR 0019), re-validert mot domeneskjemaet.

**Persistens:** `persistMatvaretabellenImport` tar valgfritt `provenanceRun` + et `provenanceRuns`-repo
og skriver kjøringen FØRST (entitetene refererer den), med konsistenssjekk av `provenanceRunId`. Uten
kjøring fungerer flyten som før (med en caveat). Orchestratoren bygger ikke en kjøring selv.

## Konsekvenser

- Ny enum-verdi + migrasjon `20260608120000_provenance_run_source_import.sql` (drop/add CHECK,
  idempotent), verifisert i migrasjons-CI (`supabase/test/verify.sql`).
- Ingen live Supabase/Inngest; alt testet in-memory + `next build`. Importen forblir `needs_review`.
- Framtidige kildeimporter (andre godkjente kilder) gjenbruker `source_import` + samme mønster i stedet
  for én run-type per kilde.
