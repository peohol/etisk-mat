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
  `insert`/`upsert` tar `(row, evidenceIds)` og adapteren skriver/erstatter rader i
  `ingredient_evidence`; `selectById`/`selectAll` returnerer `{ row, evidenceIds }`. Ved
  `upsert` erstattes koblingene (slett + sett inn).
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
- **Auto-opprette snapshot ved alias-lagring:** forkastet – konsistent med EvidenceItem:
  snapshotet forventes å finnes (FK), opprettes ikke implisitt.
