# ADR 0014: Persistens for ingredients, ingredient_evidence og ingredient_aliases (8B-2B)

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

Neste persistenslag er ingredienser med bevis-koblinger og aliaser. Bygger på ADR 0011/0013.
To utfordringer: `Ingredient.evidenceIds` er en liste som i databasen ligger i en
koblingstabell (`ingredient_evidence`), og `IngredientAlias.source` er et innebygd
(valgfritt) SourceMetadata som normaliseres til `source_snapshot_id`.

## Beslutninger

- **Migrasjon:** `ingredients`, `ingredient_evidence` (koblingstabell) og `ingredient_aliases`
  (RLS server-only). "Publisert krever bevis" spenner over koblingstabellen og håndheves i
  Zod/repository, ikke som DB-`CHECK`.
- **Bevis-kobling i porten:** `IngredientRowStore` behandler ingrediensen som ett aggregat –
  `insert`/`upsert` tar `(row, evidenceIds)`; `selectById`/`selectAll` returnerer
  `{ row, evidenceIds }`.
- **Atomisk lagring (RPC):** Supabase-adapteren skriver via transaksjonelle Postgres-funksjoner
  (`insert_ingredient_with_evidence` / `upsert_ingredient_with_evidence`), slik at ingrediensraden
  og bevis-koblingene lagres i én transaksjon. Feiler en del (FK/CHECK/PK), rulles alt tilbake –
  vi etterlater aldri en publisert ingrediens uten gyldige bevis. `evidenceIds` dedupliseres som
  et sett (i repository-laget og i SQL).
- **Sikkerhet:** funksjonene er `SECURITY INVOKER`, ment kun for server-side bruk. `EXECUTE` er
  trukket fra `PUBLIC` (verken anon eller authenticated kan kalle dem) og gitt **eksplisitt** til
  `service_role` (server-side via repository-laget).
- **Alias-kilde:** `toIngredientAliasRow` lagrer `source_snapshot_id = source?.id`; det
  innebygde source-objektet lagres ikke i alias-raden. Ved lesing rekonstrueres kilden fra
  `source_snapshots` (samme mønster som EvidenceItem).
- **Refererte id-er policy-sjekkes før DB:** `Ingredient.id` og hver `evidenceId`, samt
  `IngredientAlias.id`, `ingredientId` og (hvis satt) `source.id`, må tilfredsstille
  UUID-policyen før noen DB-skriving/-oppslag. Read-id-guard på lese/slette.
- **Referanse-eksistens:** FK-er i databasen (`ingredient_evidence.evidence_id`,
  `ingredient_aliases.source_snapshot_id`/`ingredient_id`) dekker eksistens i ekte Supabase.
  Vi legger ikke til egne eksistenssjekker i denne fasen (kun UUID-format/policy).

## Konsekvenser

- Ingrediensen kan lagres/leses som ett aggregat inkludert bevis-id-er.
- Aliaser kan bære valgfri kilde uten å duplisere snapshot-data.
- Lesing av lister gjør ekstra oppslag (snapshot-oppløsning for aliaser med kilde); akseptabelt i v1.

## Alternativer vurdert

- **evidence_ids som `uuid[]`-kolonne på ingredients:** forkastet – koblingstabell gir
  referanseintegritet (FK til evidence_items).
- **To separate skrivinger (insert + erstatt koblinger) uten transaksjon:** forkastet (P1) –
  kunne etterlate en foreldreløs ingrediensrad ved feil i koblingssteget.
- **Best-effort rollback i adapteren:** forkastet som primærløsning – ikke ekte atomisk
  (dekker ikke `upsert` godt); transaksjonell RPC er korrekt.
- **Auto-opprette snapshot ved alias-lagring:** forkastet – konsistent med EvidenceItem:
  snapshotet forventes å finnes (FK), opprettes ikke implisitt.
