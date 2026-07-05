# ADR 0167: Ingen ingrediens er «innebygd» – slett-overlegg for katalog-ingredienser

- Status: Vedtatt
- Dato: 2026-07-05
- Kontekst-arv: ADR 0085 (admin ingrediens-/oppskriftshåndtering), ADR 0130/0131 (datalån),
  ADR 0133 (dev-seed av publisert korpus), ADR 0141–0143 (web leser oppskrifter live fra DB),
  ADR 0152 (admin på innholdssidene), ADR 0157 (live-katalog-allowlist).

## Kontekst

Admin kunne ikke slette ingrediensene «Yoghurt» og «Pico de gallo» fra ingrediens-siden. Årsaken:
`buildIngredientAdminExtras` satte `deletable: !isCatalog && unused`, der `isCatalog` var sann for
enhver ingrediens som kom fra den committede katalogen (Matvaretabellen-korpuset + pipeline-
ingrediensutkast, ADR 0133/0143). UI-teksten sa rett ut at ingrediensen «er en del av det innebygde
ingredienssettet og kan ikke slettes herfra».

Undersøkelse av dev-databasen viste at problemet var mye større enn de to nevnte: **alle** 84
ingrediensene i `ingredients`-tabellen stammer fra katalogen og var dermed underlagt denne sperren.
Kun étt oppskrift er live-allowlistet (`recipe-speilegg`, ADR 0157) og bruker kun én ingrediens
(«Egg») – de øvrige 83, inkludert Yoghurt og Pico de gallo, telles som «ikke i bruk» og ble derfor
vist som «innebygd, kan ikke slettes» selv om en databaserad faktisk fantes for dem.

Repo-eier ba om at (a) Yoghurt og Pico de gallo slettes nå, og (b) **ingen** ingrediens (eller
oppskrift) noensinne skal være unntatt fra sletting fordi den er «innebygd» eller lagret annerledes
enn de øvrige. Repo-eier valgte samtidig et begrenset omfang for selve ryddingen nå: kun de to nevnte
ingrediensene slettes i denne omgangen – de øvrige ~82 katalog-ingrediensene (mange knyttet til
oppskrifter som allerede ligger i godkjenningskøen, f.eks. guacamole/tzatziki) etterlates urørt, men
blir teknisk sett like slettbare som alt annet.

For **oppskrifter** finnes ingen tilsvarende sperre: `setRecipeVisibilityAction` (ADR 0085) skjuler/
sletter enhver oppskrift uniformt via `recipe_admin_state`, uavhengig av opprinnelse. Denne ADR-en
gjelder derfor kun ingrediens-siden.

Hvorfor holder det ikke å bare fjerne `!isCatalog`-sjekken? Katalog-ingrediensene *vises* fra den
committede fixturen (`published-ingredients.ts`), ikke fra databaseraden – siden foretrekker katalog-
data over en ev. databaserad (`resolved = published ?? liveIngredient`) for at nærings-/miljø-/
velferds-/prisdata skal forbli deterministisk kildebelagt (prinsipp 9). Å slette KUN databaseraden
ville derfor ikke fått ingrediensen til å forsvinne fra appen – katalogen ville fortsatt vist den.

## Beslutning

1. **`deletable` avhenger aldri av opprinnelse.** `buildIngredientAdminExtras` mister `isCatalog`-
   parameteren; `unused` er nå eneste kriterium (identisk for alle ingredienser, uansett kilde).
   `resolveIngredientStorageId` (allerede identitet for ekte uuid-er) brukes ubetinget til å bygge
   bro mellom fixture-id og lagrings-id, i stedet for kun for katalog-ingredienser.
2. **Nytt permanent slett-overlegg for katalog-ingredienser**: `ingredient_admin_state`
   (`ingredient_key text primary key, created_at timestamptz`). Speiler `recipe_admin_state` (ADR
   0085): katalogen bygges fra committede fixtures den ikke kan redigere direkte, så sletting av en
   katalog-ingrediens lagres som én overleggspost i stedet for en radsletting. Radens blotte
   eksistens betyr slettet – kun én tilstand finnes, så ingen egen `state`-kolonne. `ingredient_key`
   er ALLTID fixture-/korpus-id-en (f.eks. «ing-mvt-yoghurt»), samme id katalogen selv nøkler på.
   Overlegget er permanent (ingen gjenoppretting fra flaten), akkurat som oppskriftenes `deleted`.
3. **`loadPublishedIngredients()` filtrerer bort slettede id-er** (`excludeDeletedIngredients`, ren
   funksjon) før visningsoverlegg. Both ingrediens-lista (`/ingredienser`) og detaljsiden bruker
   denne per-forespørsel-varianten, så en slettet katalog-ingrediens forsvinner umiddelbart fra
   begge. Den synkrone seed-katalogen (`publishedIngredients`, brukt av søk/handleliste/«hva kan jeg
   lage») leser ikke Supabase og kan derfor fortsatt vise en nylig slettet ingrediens til neste
   deploy – akseptert, samme kompromiss som ADR 0142 gjorde bevisst for disse sekundære flatene.
4. **`deleteUnusedIngredient`-handlingen** løser nå alltid opp `ingredientId` til lagrings-id før
   bruks-sjekk og sletting. For katalog-opphav (id-en er ikke en uuid): slett databaseraden når
   (hvis) den finnes – `EntityNotFoundError` er ikke en feil her, siden en katalog-ingrediens kan
   mangle egen rad ennå – og skriv i tillegg overleggsposten. For rene live-ingredienser (allerede
   uuid, aldri vist fra katalogen): kun radsletting, som før.
5. **UI-teksten fjernes.** «Er en del av det innebygde ingredienssettet og kan ikke slettes herfra»
   er borte. Enhver ubrukt ingrediens viser samme «du kan slette den»-melding og samme knapp.
6. **Engangsopprydding (denne PR-en):** Yoghurt (`ing-mvt-yoghurt`) og Pico de gallo
   (`ing-pico-de-gallo`) slettes via mekanismen over. De øvrige katalog-ingrediensene er urørt.

## Konsekvenser

- Ingen ingrediens kan noensinne igjen vises som «innebygd, kan ikke slettes» – sletting er nå ett
  konsistent kriterium (i bruk / ikke i bruk) for alle ingredienser, uansett hvor de kom fra.
- Katalog-/korpus-mekanismen (Matvaretabellen + pipeline-utkast som deterministisk kilde for nærings-
  /miljø-/velferds-/prisdata, ADR 0133/0142/0157) er UENDRET – kun slettbarheten er rettet. Dette er
  bevisst: den mekanismen leverer prinsipp 9s krav om deterministiske, kildebelagte tall, og er ikke
  hva denne henvendelsen gjaldt.
- En slettet katalog-ingrediens som en FRAMTIDIG oppskrift refererer (f.eks. hvis tzatziki
  publiseres og trenger «Yoghurt naturell»/dens Matvaretabellen-lån) vil IKKE automatisk gjenoppstå –
  overlegget er permanent, akkurat som en slettet oppskrift. Pipelinen må da kildebelegge en ny
  ingrediens (ny id) eller admin må bevisst fjerne overleggsraden i databasen. Ingen kode håndhever
  dette ennå (samme modenhetsnivå som oppskriftenes `deleted`-tilstand); flagget som kjent
  begrensning, ikke løst her.
- Den synkrone seed-katalogen (søk/handleliste/pantry) kan vise en nylig slettet ingrediens til neste
  deploy – et bevisst, lite avvik (samme som ADR 0142), ikke en feil.

## Alternativer vurdert

- **Fjerne hele katalog-/fixture-rendring og gjøre ingrediensvisningen 100 % DB-drevet** (ADR
  0141–0143-mønsteret, men for ingredienser): forkastet for denne PR-en. Nærings-/miljø-/velferds-/
  prisberegning for katalog-ingredienser er nøkkelbasert mot statiske, versjonerte datasett
  (`@etisk-mat/impact`, Kassalapp-snapshots) – å legge dette om til live DB-bevis er en mye større,
  selvstendig migrering uten sammenheng med den faktiske henvendelsen (kan ikke slette to
  ingredienser), og ville økt blindsonen for feil betydelig for lite gevinst nå.
- **Slette alle ~83 ubrukte katalog-ingredienser med det samme** (fullt samsvar med en ordrett lesning
  av «slett alle ingredienser dette gjelder»): forkastet etter avklaring med repo-eier. De fleste av
  disse er kildebelagt curatorarbeid knyttet til oppskrifter som allerede ligger i godkjenningskøen;
  repo-eier valgte å beholde dem og heller sikre at REGELEN (aldri «innebygd») er fikset for godt.
