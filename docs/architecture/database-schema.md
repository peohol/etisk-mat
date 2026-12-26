# Database-/persistensdesign

> **Status:** Skjemaet er **implementert** som kjørbare migrations i `supabase/migrations/`
> (Fase 8B), med en server-side Supabase-klient (`packages/repository/src/supabase/client.ts`)
> og `.env.example`. Repoet kobler seg **ikke** til noen database, og ingen hemmeligheter ligger
> her – migrasjonene kjøres manuelt (se `supabase/README.md`). Dette dokumentet er den levende
> skjema-referansen og holdes i synk med migrasjonene. Se ADR 0011–0019.

Målet er å beskrive hvordan domenemodellene (`packages/domain`) mappes til Postgres/Supabase.
SQL-blokkene under speiler migrasjonene; ved avvik er migrasjonene autoritative.

## Prinsipper

1. **Zod er kilde til sannhet.** Tabellene speiler domeneskjemaene. Når domenet endres,
   oppdateres skjemaforslaget her. Repository-laget validerer mot Zod før innskriving.
2. **Validering før lagring.** All skriving går via repository-laget (se
   `packages/repository`). Ingen direkte `insert`/`update` utenom dette laget.
3. **UUID i produksjon.** Primærnøkler er `uuid`. Lesbare fixture-ID-er lagres ikke i
   produksjonstabeller (se ADR 0009 og `idMeetsPolicy`).
4. **Enums som `text` + `CHECK`.** Vi speiler Zod-enums med `CHECK`-constraints framfor
   native Postgres-enums, slik at vokabular kan utvides uten tunge migrations. Zod forblir
   autoritativ.
5. **JSONB for innebygde strukturer.** Sammensatte felter uten egen tabell (f.eks.
   `ScoreExplanation`, `PromptVersionRef`) lagres som `jsonb`.
6. **Invarianter speiles der det er praktisk.** Enkle invarianter blir `CHECK`; invarianter
   som spenner over flere tabeller håndheves i repository-laget (dokumentert per tabell).
   Bruk `cardinality(arr) > 0` for "ikke tom"-sjekker: `array_length(arr, 1)` gir `NULL` på
   tom array, og en `CHECK` avviser bare `FALSE` (ikke `NULL`).

## Konvensjoner

- `id uuid primary key` med mindre annet er nevnt.
- `created_at`/`updated_at`/`*_at` er `timestamptz`.
- Tallverdier: `double precision` (kan strammes til `numeric` ved behov).
- Referansetabeller (`*_id uuid references ...`) der integritet er klar.
- Polymorfe referanser (`subject_type` + `subject_id`) har **ingen** hard FK; integritet
  håndheves i repository-laget.

## Tabeller

### source_records
Speiler `SourceRecord` (kilderegisteret). **Implementert** som Supabase-migration i Fase 8B-1
(`supabase/migrations/`), med RLS aktivert uten policyer (server-only). Forslaget under er
holdt i synk med migrasjonen.

```sql
create table source_records (
  id uuid primary key,
  title text not null,
  source_type text not null
    check (source_type in ('scientific_publication','database','official_guideline','manufacturer','manual_entry','other')),
  publisher text,
  url text,
  license text,
  source_version text,
  reliability_tier text not null default 'unknown'
    check (reliability_tier in ('high','medium','low','unknown')),
  approval_status text not null default 'candidate'
    check (approval_status in ('candidate','approved','restricted','rejected')),
  allowed_use text not null default 'unknown'
    check (allowed_use in ('full','reference_only','metadata_only','restricted','unknown')),
  allowed_for_dimensions text[] not null default '{}',
  retrieval_methods_allowed text[] not null default '{}',
  update_cadence text not null default 'unknown'
    check (update_cadence in ('static','periodic','continuous','unknown')),
  notes text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  -- Speiler Zod-refine: approved krever lisens + konkret allowedUse + minst én dimensjon.
  constraint source_records_approved_requires_assessment check (
    approval_status <> 'approved'
    or (license is not null and allowed_use <> 'unknown' and cardinality(allowed_for_dimensions) > 0)
  )
);
```

### source_snapshots
Speiler `SourceMetadata` (snapshot-spesifikk provenance). **Implementert** i Fase 8B-2A
(`supabase/migrations/`). I domenet er denne innebygd i oppskrifter/bevis; i databasen
normaliseres den til egne rader, og andre tabeller refererer via `source_snapshot_id`.

```sql
create table source_snapshots (
  id uuid primary key,
  source_record_id uuid references source_records(id),
  source_type text not null
    check (source_type in ('scientific_publication','database','official_guideline','manufacturer','manual_entry','other')),
  title text not null,
  url text,
  publisher text,
  authors text[],
  published_at date,
  retrieved_at timestamptz not null,
  retrieval_method text not null default 'manual'
    check (retrieval_method in ('manual','api','file_import','other')),
  reliability_tier text not null default 'unknown'
    check (reliability_tier in ('high','medium','low','unknown')),
  source_version text,
  snapshot_hash text,
  license text,
  notes text
);
```

### evidence_items
Speiler `EvidenceItem`. **Implementert** i Fase 8B-2A (`supabase/migrations/`). `subject_*` er
polymorf. Det innebygde `source` normaliseres til `source_snapshot_id` og rekonstrueres ved lesing.
Nullable `provenance_run_id` (valgfri FK → `provenance_runs`) lagt til i Fase 8B-2C-ii-d (ADR 0019).
`value_unit`-CHECK utvidet med `g_sugar`/`g_saturated_fat` (migrasjon `…210000`, speiler
`EvidenceValueUnit`); CHECK-en dropfes og legges til på nytt (samme navn `evidence_items_value_unit_check`).
Senere utvidet for `health@1.2.0` (migrasjon `…20260621120000`, ADR 0100) med strukturert sukker-skille
(`g_total_sugar`/`g_added_sugar`) og en mikronæringsmodell (`mg_*`/`µg_*`), og samtidig synket med `g_per_ml`.
Migrasjonene er kilden til sannhet for den fulle enumlisten; SQL-blokken under er illustrativ og ikke uttømmende.

```sql
create table evidence_items (
  id uuid primary key,
  subject_type text check (subject_type in ('ingredient','recipe')),
  subject_id uuid,
  claim text not null,
  dimension text
    check (dimension in ('health','environment','welfare','ethics','price')),
  value double precision,
  value_unit text
    check (value_unit in ('g','mg','µg','kcal','kJ','g_protein','g_fat','g_carbohydrate','g_fiber','g_salt','g_sugar','g_saturated_fat','kg_co2e','l_water','m2_land','nok','unknown')),
  value_unit_text text,
  value_basis text
    check (value_basis in ('per_100g','per_kg','per_serving','per_item','absolute')),
  source_snapshot_id uuid not null references source_snapshots(id),
  confidence double precision not null check (confidence between 0 and 1),
  retrieved_at timestamptz not null,
  notes text,
  provenance_run_id uuid references provenance_runs(id),
  -- Speiler Zod-refine: tallbevis krever enhet og grunnlag.
  constraint evidence_items_value_requires_unit_basis check (
    value is null or (value_unit is not null and value_basis is not null)
  )
);
```

### provenance_runs
Speiler `ProvenanceRun`. **Implementert** i Fase 8B-2C-ii-a (`supabase/migrations/`).
`steps`/`outputs` normaliseres til egne tabeller (under); `sourceIds`/`evidenceIds` til
join-tabellene `provenance_run_sources`/`provenance_run_evidence` (med FK).
`promptVersion`/`modelRef`/`inputSnapshot` lagres som `jsonb` (små referanseobjekter).

```sql
create table provenance_runs (
  id uuid primary key,
  run_type text not null
    check (run_type in ('recipe_import','recipe_standardization','ingredient_extraction','evidence_review','scoring')),
  status text not null default 'draft'
    check (status in ('draft','succeeded','failed','needs_review')),
  created_by text not null check (created_by in ('human','agent','system')),
  started_at timestamptz not null,
  completed_at timestamptz,
  prompt_version jsonb,
  model_ref jsonb,
  input_hash text,
  output_hash text,
  input_snapshot jsonb,
  confidence double precision check (confidence between 0 and 1),
  errors text[] not null default '{}',
  warnings text[] not null default '{}',
  notes text,
  -- Speiler Zod-refine: succeeded krever outputHash.
  constraint provenance_runs_succeeded_requires_output_hash check (
    status <> 'succeeded' or output_hash is not null
  )
);

-- sourceIds/evidenceIds normaliseres til join-tabeller (ikke inline-kolonner på run-raden).
create table provenance_run_sources (
  provenance_run_id uuid not null references provenance_runs(id) on delete cascade,
  source_snapshot_id uuid not null references source_snapshots(id),
  primary key (provenance_run_id, source_snapshot_id)
);

create table provenance_run_evidence (
  provenance_run_id uuid not null references provenance_runs(id) on delete cascade,
  evidence_id uuid not null references evidence_items(id),
  primary key (provenance_run_id, evidence_id)
);
```

### agent_steps
Speiler `AgentStep` (delsteg i en kjøring). **Implementert** i Fase 8B-2C-ii-a; `position`
bevarer rekkefølge.

```sql
create table agent_steps (
  id uuid primary key,
  provenance_run_id uuid not null references provenance_runs(id) on delete cascade,
  step_type text not null
    check (step_type in ('source_review','extraction','translation','unit_conversion','validation','scoring','critique')),
  status text not null default 'pending'
    check (status in ('pending','succeeded','failed','skipped','needs_review')),
  started_at timestamptz,
  completed_at timestamptz,
  input jsonb,
  confidence double precision check (confidence between 0 and 1),
  errors text[] not null default '{}',
  warnings text[] not null default '{}',
  notes text,
  position integer not null
);
```

### agent_outputs
Speiler `AgentOutput`. **Implementert** i Fase 8B-2C-ii-a. Domenet har ingen egen `id`;
databasen legger til en surrogatnøkkel. Run-nivå outputs har `agent_step_id = null`, steg-output
har `agent_step_id` satt. `storedEntityIds` lagres som `uuid[]` (polymorf, ingen FK).
Hver output hører alltid til en kjøring (`provenance_run_id not null`) og kan i tillegg være
knyttet til et delsteg.

```sql
create table agent_outputs (
  id uuid primary key default gen_random_uuid(),
  provenance_run_id uuid not null references provenance_runs(id) on delete cascade,
  agent_step_id uuid references agent_steps(id) on delete cascade,
  position integer not null default 0,
  schema_name text not null,
  schema_version text not null,
  validated boolean not null default false,
  validation_errors text[] not null default '{}',
  output_hash text,
  stored_entity_ids uuid[] not null default '{}',
  -- Speiler Zod-refine: lagrede entiteter krever validated = true.
  -- cardinality() gir 0 på tom array (array_length gir NULL og fanges ikke av CHECK).
  constraint agent_outputs_stored_requires_validated check (
    cardinality(stored_entity_ids) = 0 or validated
  )
);
```

### ingredients
Speiler `Ingredient`. **Implementert** i Fase 8B-2B (`supabase/migrations/`, inkl.
`ingredient_evidence`). `evidenceIds` modelleres som koblingstabell (under) for integritet;
"publisert krever bevis" håndheves i repository-laget (spenner over tabeller). Atomisk lagring
av ingrediens + koblinger skjer via transaksjonelle RPC-funksjoner (`*_ingredient_with_evidence`).
Nullable `provenance_run_id` (valgfri FK → `provenance_runs`) lagt til i Fase 8B-2C-ii-d (ADR 0019);
RPC-ene oppdatert til å sette kolonnen.

```sql
create table ingredients (
  id uuid primary key,
  canonical_name text not null,
  slug text not null unique,
  category text not null
    check (category in ('korn','grønnsak','frukt','belgfrukt','nøtter_frø','meieri','kjøtt','fisk_skalldyr','egg','fett_olje','krydder_urter','annet')),
  density_gram_per_ml double precision check (density_gram_per_ml > 0),
  gram_per_piece double precision check (gram_per_piece > 0),
  description text,
  status text not null default 'draft' check (status in ('draft','needs_review','published')),
  is_example_data boolean not null default false,
  provenance_run_id uuid references provenance_runs(id),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint ingredients_published_not_example check (status <> 'published' or is_example_data = false)
);

create table ingredient_evidence (
  ingredient_id uuid not null references ingredients(id) on delete cascade,
  evidence_id uuid not null references evidence_items(id) on delete cascade,
  primary key (ingredient_id, evidence_id)
);
```

### ingredient_aliases
Speiler `IngredientAlias`. **Implementert** i Fase 8B-2B (`supabase/migrations/`). Valgfri
`source` normaliseres til `source_snapshot_id` og rekonstrueres ved lesing.

```sql
create table ingredient_aliases (
  id uuid primary key,
  ingredient_id uuid not null references ingredients(id) on delete cascade,
  alias text not null,
  locale text not null default 'nb-NO',
  source_snapshot_id uuid references source_snapshots(id)
);
```

### ingredient_search_terms
Ord som bare brukes i prissøket (ADR 20261226-zbfb), for eksempel «rødvinseddik» for vineddik. Skilt fra
`ingredient_aliases`, så de aldri brukes til å koble en oppskrift til en ingrediens.
Definisjon: `supabase/migrations/20261226110000_ingredient_search_terms.sql`.

### recipes
Speiler `Recipe`. **Implementert** i Fase 8B-2C-i (`supabase/migrations/`). `source` er påkrevd →
`source_snapshot_id not null`. `ingredients` er egen tabell (under); `steps` lagres som `text[]`.
`scores` persisteres ikke her (egen `scores`-tabell i en senere fase). Nullable `provenance_run_id`
(valgfri FK → `provenance_runs`) lagt til i Fase 8B-2C-ii-d (ADR 0019); RPC-ene oppdatert.

```sql
create table recipes (
  id uuid primary key,
  title text not null,
  slug text not null unique,
  description text,
  servings int not null check (servings > 0),
  source_snapshot_id uuid not null references source_snapshots(id),
  status text not null default 'draft' check (status in ('draft','needs_review','published')),
  is_example_data boolean not null default false,
  tags text[] not null default '{}',
  provenance_run_id uuid references provenance_runs(id),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint recipes_published_not_example check (status <> 'published' or is_example_data = false)
);
```

### recipe_ingredients
Speiler `RecipeIngredient`. **Implementert** i Fase 8B-2C-i med komposittnøkkel
`(recipe_id, position)` (ingen surrogat-id; `position` bevarer rekkefølge). Mengdekonsistens
(g/ml/ts/ss) håndheves i repository/Zod, ikke som `CHECK` (krever omregningslogikk).

```sql
create table recipe_ingredients (
  recipe_id uuid not null references recipes(id) on delete cascade,
  ingredient_id uuid not null references ingredients(id),
  position integer not null,
  -- ADR 0054: begge NULL = uspesifisert mengde (domenets `unspecifiedQuantity: true`).
  display_quantity double precision check (display_quantity > 0),
  display_unit text check (display_unit in ('g','ml','ts','ss','stk')),
  -- ADR 0029: kanonisk masse er nullable (telte `stk`-linjer uten standardvekt). Kun `stk` får
  -- utelate den; deterministiske enheter (g/ml/ts/ss) må ha den, paret.
  canonical_quantity double precision check (canonical_quantity > 0),
  canonical_unit text check (canonical_unit in ('g','ml')),
  note text,
  -- ADR 0054: seksjon i ingredienslisten («Tomatsaus», «Hvit saus»). NULL = utenfor seksjonene.
  section text,
  optional boolean not null default false,
  -- ADR 0120: underoppskrift-referanse. NULL for vanlige linjer; ellers peker den på en `recipes`-rad
  -- (linjen er en sammensatt rett brukt som «ingrediens»). ON DELETE SET NULL.
  sub_recipe_id uuid references recipes(id) on delete set null,
  primary key (recipe_id, position),
  constraint recipe_ingredients_quantity_pairing check (
    ((canonical_quantity is null) = (canonical_unit is null))
    and ((display_quantity is null) = (display_unit is null))
    and (display_unit is null or display_unit = 'stk' or canonical_quantity is not null)
    and (display_unit is not null or canonical_quantity is null)
  )
);
```

### recipe_steps
Speiler `RecipeStep` (ADR 0026/0027). **Implementert** (migrasjon + atomisk RPC `replace_recipe_steps`)
i matlagingsmodus fase 3. Komposittnøkkel `(recipe_id, position)` (`position` = `RecipeStep.order`);
liste-/strukturfelt som `jsonb`; `provenance_run_id` peker på agent-genereringskjøringen (null for
deterministisk baseline). `ingredient_refs[].recipeIngredientPosition` pre-sjekkes mot
`recipe_ingredients(recipe_id, position)` i repository-laget (ikke FK siden den ligger i `jsonb`).

```sql
create table recipe_steps (
  recipe_id uuid not null references recipes(id) on delete cascade,
  position integer not null,
  step_id text not null,
  kind text not null check (kind in (
    'preheat','gather_ingredients','gather_equipment','prep','measure','combine',
    'cook','bake','wait','rest','serve','note'
  )),
  step_text text not null,
  timer jsonb,
  sensory_cue text,
  ingredient_refs jsonb not null default '[]'::jsonb,
  equipment jsonb not null default '[]'::jsonb,
  depends_on jsonb not null default '[]'::jsonb,
  provenance_run_id uuid references provenance_runs(id),
  primary key (recipe_id, position)
);
```

### scores
Speiler `Score`. **Implementert** i Fase 8B-2C-ii-b. Domenet har ingen egen `id`; repository-laget
pakker Score i en `ScoreRecord` (`{ id, score, provenanceRunId? }`) – se ADR 0017. `subject_*` er
polymorf (ingen FK på `subject_id`). `explanation` lagres som `jsonb`; `provenance_run_id` er valgfri FK.

```sql
create table scores (
  id uuid primary key,
  subject_type text not null check (subject_type in ('ingredient','recipe')),
  subject_id uuid not null,
  dimension text not null
    check (dimension in ('health','environment','welfare','ethics','price')),
  basis text not null default 'unspecified'
    check (basis in ('per_serving','per_100g','total','unspecified')),
  value double precision not null check (value between 0 and 100),
  confidence double precision not null check (confidence between 0 and 1),
  formula_version text not null,
  data_version text,
  computed_at timestamptz not null,
  explanation jsonb not null,
  is_example_data boolean not null default false
);
```

### attribute_provenance
Speiler `AttributeProvenance`. **Implementert** i Fase 8B-2C-ii-c (ADR 0018). I motsetning til
8A-skissen er `evidence_ids`/`source_ids` normalisert til koblingstabeller (FK-integritet mot
`evidence_items` / `source_snapshots`). Zod-refinen «minst ett bevis eller én kilde» håndheves i
repository-laget (barna settes inn separat fra forelder-raden, så det er ingen array-kolonne å
CHECK-e). `subject_*` er polymorf (ingen FK på `subject_id`); `provenance_run_id` er valgfri FK.
Skriving går atomisk via `insert_attribute_provenance` / `upsert_attribute_provenance` (server-only).

```sql
create table attribute_provenance (
  id uuid primary key,
  subject_type text not null check (subject_type in ('ingredient','recipe')),
  subject_id uuid not null,
  attribute text not null,
  value double precision,
  value_unit text,
  confidence double precision not null check (confidence between 0 and 1),
  provenance_run_id uuid references provenance_runs(id),
  notes text,
  created_at timestamptz not null default now()
);

create table attribute_provenance_evidence (
  attribute_provenance_id uuid not null references attribute_provenance(id) on delete cascade,
  evidence_id uuid not null references evidence_items(id),
  primary key (attribute_provenance_id, evidence_id)
);

create table attribute_provenance_sources (
  attribute_provenance_id uuid not null references attribute_provenance(id) on delete cascade,
  source_snapshot_id uuid not null references source_snapshots(id),
  primary key (attribute_provenance_id, source_snapshot_id)
);
```

## Indekser (foreslått)

- Unike: `ingredients.slug`, `recipes.slug`.
- FK-indekser: `recipe_ingredients(recipe_id)`, `agent_steps(provenance_run_id)`,
  `agent_outputs(provenance_run_id)`, `ingredient_aliases(ingredient_id)`,
  `ingredients(provenance_run_id)`, `recipes(provenance_run_id)`,
  `evidence_items(provenance_run_id)`, m.fl.
- Polymorfe oppslag: `scores(subject_type, subject_id)`,
  `evidence_items(subject_type, subject_id)`, `attribute_provenance(subject_type, subject_id)`.

## Hvordan repository-laget håndhever kontraktene

- **Valider mot Zod** (`unknown` → domenetype) før enhver `insert`/`update`.
- **Krev UUID** for produksjonslagring (`idMeetsPolicy` + `DEFAULT_PRODUCTION_POLICY`);
  fixture-ID-er avvises i produksjonskontekst.
- **Referansesjekker** (`ReferenceValidationPolicy`) før lagring:
  - `source_snapshot_id`/`sourceRecordId` finnes, og referert `SourceRecord` har
    `approval_status = 'approved'`.
  - `provenance_run_id` finnes når satt.
- **Returner validerte domenetyper** (samme kontrakt som `InMemoryRepository`).
- **Ingen direkte databasebruk** utenom repository-laget.

## Åpne beslutninger (før Fase 8B)

- **Referanselister:** koblingstabeller vs. `uuid[]` for `evidence_ids`/`source_ids`
  (integritet vs. enkelhet). Forslaget bruker koblingstabell for ingrediens↔bevis og
  `uuid[]` for løsere lister.
- **Polymorfe FK-er:** `subject_type/subject_id` uten hard FK – vurder evt. delte
  partielle FK-er eller egne kolonner per type.
- **Enum-håndtering:** `text` + `CHECK` nå; vurder generering av `CHECK` fra Zod for å unngå
  drift.
- **`numeric` vs `double precision`** for nærings-/miljøtall (presisjon).
- **Row Level Security (RLS)** i Supabase: policyer defineres i 8B.
- **Migrasjonsverktøy:** Supabase migrations vs. annet – velges i 8B.
- **Sletting/versjonering:** soft delete? historikk på skårer?
