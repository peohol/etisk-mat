# ADR 0019: Valgfri provenanceRunId-kobling i produserte entiteter (8B-2C-ii-d)

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

`ProvenanceRun` (ADR 0004) sporer pipeline-kjøringer. Vi vil kunne spore produserte entiteter
tilbake til kjøringen som lagde/oppdaterte dem. `Score` (ADR 0017) og `AttributeProvenance`
(ADR 0018) har allerede `provenanceRunId`; det som gjenstår er `Ingredient`, `Recipe` og
`EvidenceItem`.

Vi vil ikke gjøre koblingen obligatorisk nå: eksisterende fixture-/seed-data har ingen
kjøring, og migrasjonsrekkefølge/backfill bør håndteres separat.

## Beslutninger

- **Domene:** valgfritt `provenanceRunId?: Id` på `Ingredient`, `Recipe` og `EvidenceItem`.
  Ikke påkrevd ennå (ingen `refine` som krever det). `ScoreRecord`/`AttributeProvenance` endres
  ikke (de har feltet fra før).
- **Migrasjon:** nullable `provenance_run_id uuid references provenance_runs(id)` på `ingredients`,
  `recipes` og `evidence_items`, med FK-indekser. **Ingen backfill, ikke NOT NULL.** `evidence_items`
  skrives direkte (kolonnen er nok), mens ingrediens-/oppskrift-RPC-ene
  (`*_ingredient_with_evidence`, `*_recipe_with_ingredients`) oppdateres via `create or replace`
  til å sette kolonnen. EXECUTE-grants re-asserteres (server-only: trukket fra `public`, gitt til
  `service_role`).
- **Mapping:** `provenanceRunId` ↔ `provenance_run_id` i alle tre to/from-funksjonene.
- **Repository:** når `provenanceRunId` er satt, håndheves UUID-policy før DB og det sjekkes at
  kjøringen finnes – via en liten, **delt** `ProvenanceRunReferenceChecker` (`provenanceRunExists`).
  `undefined` er fortsatt tillatt. Eksisterende kontrakter, referansesjekker (kilde/approval) og
  read-id-guards er uendret.
- **Egen, delt referansesjekk-port:** `ProvenanceRunReferenceChecker` er bevisst smal og ny – ikke
  en utvidelse av `ReferenceChecker` – for å unngå å bryte eksisterende test-fakes. Brukes av alle
  tre repositoryene (og speiler sjekken Score/AttributeProvenance allerede gjør).

## Konsekvenser

- Produserte entiteter kan nå knyttes til kjøringen som lagde dem, med FK-integritet og
  eksistenssjekk – men koblingen er valgfri, så eksisterende data forblir gyldig.
- Ingrediens-/oppskrift-RPC-ene må holdes i synk med tabellkolonnene (oppdatert her).
- En senere fase kan vurdere å gjøre `provenanceRunId` obligatorisk for ikke-eksempeldata, med
  backfill.

## Avgrensninger

- Ingen endring av scoringformler, agentlogikk, import/crawling eller UI.
- Ingen reelle data; ingen auth; ingen Inngest; ingen service-role i klientkode.
- `provenanceRunId` blir **ikke** obligatorisk i denne fasen.

## Alternativer vurdert

- **Gjøre feltet påkrevd nå:** forkastet – bryter fixtures/seed og krever backfill og en bestemt
  migrasjonsrekkefølge.
- **Utvide `ReferenceChecker` med `provenanceRunExists`:** forkastet – ville brutt eksisterende
  fakes; en egen, smal, delt port er enklere å teste.
- **Egen koblingstabell for entitet→kjøring:** unødvendig for en valgfri 1:1-FK.
