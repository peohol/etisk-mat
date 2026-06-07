# ADR 0015: Persistens for recipes og recipe_ingredients (8B-2C-i)

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

Oppskriften er et aggregat: en oppskriftsrad med ordnede linjer (`recipe_ingredients`),
en påkrevd innebygd kilde (`source`, normalisert til `source_snapshot_id`) og beregnede
oppskriftsskårer (`scores`). Bygger på ADR 0013 (snapshots/bevis) og 0014 (atomisk RPC).

## Beslutninger

- **Migrasjon:** `recipes` og `recipe_ingredients` (RLS server-only). `recipes` har en
  `steps text[]`-kolonne (skjemaforslaget i ADR 0011 utelot steg – lagt til her).
- **Komposittnøkkel for linjer:** `recipe_ingredients` bruker `primary key (recipe_id, position)`
  i stedet for en surrogat-uuid, siden domenets `RecipeIngredient` ikke har egen id. `position`
  bevarer rekkefølgen. (Avvik fra det opprinnelige skjemaforslaget med surrogatnøkkel.)
- **Atomisk RPC:** `insert_recipe_with_ingredients` / `upsert_recipe_with_ingredients` skriver
  oppskriftsrad + linjer i én transaksjon. `SECURITY INVOKER`; `EXECUTE` trukket fra `PUBLIC`
  og gitt eksplisitt til `service_role` (server-only via repository-laget).
- **Kilde:** `source` normaliseres til `source_snapshot_id`, rekonstrueres ved lesing.
  Approval valideres mot det LAGREDE snapshotet (ikke embedded source), som for EvidenceItem.
- **UUID-policy før DB:** `recipe.id`, `source.id` og hver linjes `ingredientId` må
  tilfredsstille policyen før noen DB-kall; read-id-guard på lese/slette.
- **Scores utsatt:** oppskriftsskårer persisteres IKKE i denne fasen (ingen `scores`-kolonne;
  egen `scores`-tabell kommer i 8B-2C-ii). Repository normaliserer `scores` til `[]` ved
  lagring/lesing for konsistens.

## Konsekvenser

- Oppskriften kan lagres/leses som ett aggregat med bevart linjerekkefølge.
- Mengdekonsistens på linjer håndheves av Zod (domeneskjemaet) før DB.
- `scores` round-trippes ikke før scores-tabellen finnes; dette er bevisst og dokumentert.

## Alternativer vurdert

- **Surrogat-uuid på linjer:** forkastet – krever id-generering uten domeneverdi; komposittnøkkel
  (recipe_id, position) er enklere og bevarer rekkefølge.
- **scores som jsonb på recipes:** forkastet – egen normalisert `scores`-tabell er planlagt (8B-2C-ii).
