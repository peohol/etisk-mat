# ADR 0168 – Admin-redigerbare matvarekategorier (presentasjonslag oppå den semantiske kategorien)

- **Status:** vedtatt
- **Dato:** 2026-07-05
- **Beslutningstaker:** Claude (autonomt, etter repo-eier-bestilling: «Lag funksjonalitet for at admin kan
  redigere matvarekategorier og hvilke ingredienser som tilhører hvilken kategori … innholdsfortegnelse,
  dra-og-slipp rekkefølge, endre navn, opprette/slette kategorier, dra ingredienser mellom kategorier, og
  et fritekstfelt med instrukser til agenter per kategori.»)

> **Oppdatert av ADR 20261226-ggqg:** valget om at flytting til en standardkategori også retter skåringen, er nå
> gjennomført. Kjøtt, fisk, egg og meieri beholder kategorien; flyttes de, lagres det som plassering.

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
- Klientkomponenten `IngredientCategoryBrowser`: innholdsfortegnelse (KUN admin – redigerbar via samme
  dra-og-slipp som oppskriftsredigeringen, `components/dnd/useDragReorder`; vanlige besøkende bruker de
  lukkede kategoriene som innholdsfortegnelse), «Vis alle»/«Skjul alle», åpne/lukke-bare kategoriseksjoner
  (samme grid-animasjon som appens `<details>`, uten den vertikale linjen; LUKKET som standard), og et
  agent-instruks-felt per kategori for admin. Søk åpner kategoriene til treffene; å tømme søket lukker
  alle igjen. Server actions (`category-actions.ts`) persisterer hver endring; `assertAdminAction` vokter alle.
- Ingrediens-dra-og-slipp er spesialtilpasset (`components/dnd/useCategoryDrag`): siden rekkefølgen innad er
  alfabetisk finnes ingen omrokering – idet man løfter en ingrediens lukkes ALLE kategorier midlertidig og
  hver tittel blir en slippsone («Slipp her»), man slipper på ønsket kategori, og kategoritilstandene
  gjenopprettes (den lokale `open`-tilstanden røres ikke under draget). Å slippe i en STANDARDkategori
  retter også den bakenforliggende kategorien (se under); en custom-kategori setter kun en eksplisitt
  visnings-plassering.

## Konsekvenser

- Admin kan kuratere oversikten fritt uten kode/deploy, uten å påvirke skåring: den semantiske kategorien
  (og dermed dyrevelferd/etikk/helse) er urørt.
- Standardplasseringen (`semanticKey`) gjør at nye ingredienser lander fornuftig uten manuell plassering;
  admin kan overstyre per ingrediens.
- **Feilplasserte bakenforliggende kategorier (repo-eier-valg):** å dra en ingrediens inn i en av de 14
  STANDARDkategoriene retter også den semantiske kategorien via visningsoverlegget (ADR 0166) og fjerner en
  ev. eksplisitt plassering, så ingrediensen blir riktig i BÅDE visning og skåring (f.eks. «Pitabrød» ut av
  Korn). Drar man inn i en custom-kategori (uten `semanticKey`), endres kun visningen. Et ev. rettet
  visningsnavn bevares når kategorien rettes.
- **Kjent avgrensning:** pipeline-agentene leser ennå ikke `agentInstructions` for å plassere
  nyopprettede ingredienser i en matvarekategori – feltet lagres og vises nå, men konsumeres av en senere
  slice. Standardplasseringen via `semanticKey` gjelder i mellomtiden.
- **Kjent avgrensning (optimistisk klient):** klienten holder redigeringstilstanden lokalt (samme mønster
  som oppskriftsredigeringen) og oppdaterer optimistisk. To følger av det: (1) hvis en server action feiler
  (f.eks. DB nede), rulles den optimistiske endringen ikke tilbake automatisk – en feilmelding vises, og en
  sideoppdatering gjenoppretter riktig tilstand; (2) endringer gjort samtidig i en annen fane eller av en
  pipeline-agent plukkes først opp ved neste sidelast. Akseptabelt for én innholdsredaktør; kan gjøres til
  full server-avstemming i en senere slice om behovet melder seg.
- Migrasjonen må kjøres mot DEV (GitHub Actions `migrate-supabase-development.yml`) før endringen virker
  deployert. Uten tabellene degraderer oversikten til de 14 standardkategoriene (lesbar, men admin-lagring
  er inaktiv).
- Merk: både ingrediensdetaljsidens «kategori»-overlegg (ADR 0166) og et drag inn i en standardkategori
  her retter den SEMANTISKE kategorien via samme overleggstabell. For custom-kategorier brukes den
  eksplisitte plasseringen (`ingredient_category_placements`), som vinner over standardplasseringen.
