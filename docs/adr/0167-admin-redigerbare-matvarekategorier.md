# ADR 0167 – Admin-redigerbare matvarekategorier (presentasjonslag oppå den semantiske kategorien)

- **Status:** vedtatt
- **Dato:** 2026-07-05
- **Beslutningstaker:** Claude (autonomt, etter repo-eier-bestilling: «Lag funksjonalitet for at admin kan
  redigere matvarekategorier og hvilke ingredienser som tilhører hvilken kategori … innholdsfortegnelse,
  dra-og-slipp rekkefølge, endre navn, opprette/slette kategorier, dra ingredienser mellom kategorier, og
  et fritekstfelt med instrukser til agenter per kategori.»)

## Kontekst

Ingrediensoversikten (`/ingredienser`) grupperte ingrediensene etter `IngredientCategory` – en fast
14-verdis enum i `@etisk-mat/domain`. Repo-eier ønsker at en innholdsredaktør skal kunne kuratere denne
grupperingen: endre rekkefølge, gi nytt navn, opprette og slette kategorier, flytte enkeltingredienser
mellom kategorier, og skrive instrukser til agentene om hvor nye ingredienser hører hjemme.

Nøkkelspenningen: **`IngredientCategory` er ikke bare presentasjon – den driver deterministisk skåring.**
`packages/scoring` bruker kategorien til dyrevelferd (hvilke kategorier er animalske), etikk og
helse-matgruppetilpasning. Å gjøre selve enum-en fritt redigerbar ville endret skårene (bryter
prinsipp 9: deterministiske tall fra kode, ikke fra en redaktørs frie kategorisering). Kategorien kan
altså ikke være både «det skåringen bygger på» og «det redaktøren fritt omdøper/sletter».

## Beslutning

Innfør et **eget, admin-redigerbart matvarekategori-lag** for oversikten, adskilt fra den semantiske
`IngredientCategory`. Kategoriene her er RENT presentasjon: de styrer innholdsfortegnelsen og
grupperingen på `/ingredienser`, men rører aldri den semantiske kategorien eller noe deterministisk tall.
Samme «DB vinner, seed som fallback»-mønster som datalån (ADR 0130/0131), kildedyr (ADR 0136) og
visningsoverlegg (ADR 0166).

### Domenemodell (`@etisk-mat/domain`)

- `FoodCategory`: `{ id, name, sortOrder, agentInstructions?, semanticKey?, isProtected }`.
  - `semanticKey` binder en kategori til en semantisk grovkategori og gir **standardplasseringen** for
    ingredienser i den grovkategorien. Kun de 14 seed-kategoriene har den (unik når satt).
  - `isProtected` er sann for KUN «Annet» – fallback-kategorien som aldri kan slettes.
  - `agentInstructions` er fritekst-retningslinjer til fremtidige pipeline-kjøringer.
- `IngredientCategoryPlacement`: `{ ingredientId, foodCategoryId }` – eksplisitt plassering (admin dro en
  ingrediens dit) som overstyrer standardplasseringen. Nøkles på ingrediens-id-en slik den vises i
  oversikten (fixture-/utkast-id eller DB-id), samme id-rom som visningsoverlegget (ADR 0166).
- Rene, testede hjelpere: `resolveIngredientCategoryId` (eksplisitt plassering → `semanticKey`-standard →
  «Annet»), `groupByFoodCategory`, `defaultFoodCategories` (standardsettet utledet fra enum-en).

### Lagring (migrasjon `20260705130000`)

- `food_categories`: `id uuid`, `name`, `sort_order`, `agent_instructions`, `semantic_key` (nullable,
  unik når satt, CHECK mot IngredientCategory-vokabularet), `is_protected`. Seedet idempotent med de 14
  standardkategoriene (speiler enum-en; «Annet» beskyttet).
- `ingredient_category_placements`: `ingredient_id text` PK → `food_category_id uuid` (FK, `on delete
  cascade`). `text`-id uten hard FK til `ingredients`, samme som de andre overleggstabellene.
- RLS på uten policyer (server-only via service_role). Atomiske RPC-er for opprett/omdøp/sortér/instruks/
  slett kategori og sett/fjern plassering. **Sletting** flytter berørte plasseringer til «Annet» og nekter
  å slette den beskyttede kategorien; semantisk-standardplasserte ingredienser faller automatisk til
  «Annet» siden ingen kategori lenger matcher grovkategorien.
- Repository `SupabaseFoodCategoryRepository` (kategorier + plasseringer som ett aggregat).

### Anvendelse (web)

- Request-cachede web-lag `loadFoodCategories`/`loadCategoryPlacements` (`react`-cache). Faller tilbake
  til standardsettet/tom når Supabase mangler, tabellen ikke finnes ennå, eller den er tom, så oversikten
  alltid rendrer.
- `/ingredienser` (server) oppløser hver ingrediens' effektive kategori deterministisk og sender en flat
  liste + kategoriene til klienten. Agent-instruksene sendes kun til admin.
- Klientkomponenten `IngredientCategoryBrowser`: innholdsfortegnelse (for alle – navigasjon; for admin
  redigerbar via samme dra-og-slipp som oppskriftsredigeringen, `components/dnd`), åpne/lukke-bare
  kategoriseksjoner (samme grid-animasjon som appens `<details>`, uten den vertikale linjen), dra-og-slipp
  av ingredienser mellom kategoriene (kun kryss-kategori; rekkefølgen innad er alltid alfabetisk), og et
  agent-instruks-felt per kategori for admin. Server actions (`category-actions.ts`) persisterer hver
  endring; `assertAdminAction` vokter alle.

## Konsekvenser

- Admin kan kuratere oversikten fritt uten kode/deploy, uten å påvirke skåring: den semantiske kategorien
  (og dermed dyrevelferd/etikk/helse) er urørt.
- Standardplasseringen (`semanticKey`) gjør at nye ingredienser lander fornuftig uten manuell plassering;
  admin kan overstyre per ingrediens.
- **Kjent avgrensning:** pipeline-agentene leser ennå ikke `agentInstructions` for å plassere
  nyopprettede ingredienser i en matvarekategori – feltet lagres og vises nå, men konsumeres av en senere
  slice. Standardplasseringen via `semanticKey` gjelder i mellomtiden.
- **Kjent avgrensning:** en kollapset kategori med ingredienser er ikke en slippsone under et drag (det
  ville krevd å måle skjulte elementer). Standard er at alle kategorier er åpne; admin åpner en kategori
  for å slippe i den.
- **Kjent avgrensning (optimistisk klient):** klienten holder redigeringstilstanden lokalt (samme mønster
  som oppskriftsredigeringen) og oppdaterer optimistisk. To følger av det: (1) hvis en server action feiler
  (f.eks. DB nede), rulles den optimistiske endringen ikke tilbake automatisk – en feilmelding vises, og en
  sideoppdatering gjenoppretter riktig tilstand; (2) endringer gjort samtidig i en annen fane eller av en
  pipeline-agent plukkes først opp ved neste sidelast. Akseptabelt for én innholdsredaktør; kan gjøres til
  full server-avstemming i en senere slice om behovet melder seg.
- Migrasjonen må kjøres mot DEV (GitHub Actions `migrate-supabase-development.yml`) før endringen virker
  deployert. Uten tabellene degraderer oversikten til de 14 standardkategoriene (lesbar, men admin-lagring
  er inaktiv).
- Merk: ingrediensdetaljsidens «kategori»-overlegg (ADR 0166) retter fortsatt den SEMANTISKE kategorien
  (som påvirker standardplasseringen her); oversiktens dra-og-slipp setter en eksplisitt plassering som
  vinner over standarden. De to er bevisst adskilte lag.
