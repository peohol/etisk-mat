# ADR 0167: Ingen ingrediens er «innebygd» – slett-overlegg for katalog-ingredienser

- Status: Vedtatt
- Dato: 2026-07-05
- Kontekst-arv: ADR 0085 (admin ingrediens-/oppskriftshåndtering), ADR 0130/0131 (datalån),
  ADR 0133 (dev-seed av publisert korpus), ADR 0141–0143 (web leser oppskrifter live fra DB),
  ADR 0152 (admin på innholdssidene), ADR 0157 (live-katalog-allowlist).

> **Oppdatert av ADR 20261226-ggqg:** slettingen er ikke lenger permanent. Den er bare overlegget, databaseraden
> beholdes, og redaktøren kan angre den fra ingrediensoversikten.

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

Og hvorfor holder det ikke å bare gjøre `deletable` = `unused`? To ting kan gjøre en «ikke i bruk»-
ingrediens likevel nødvendig, uavhengig av opprinnelse: (1) den er en aktiv datalån-**utlåner** – en
annen ingrediens sine nærings-/tetthetstall kommer herfra (ADR 0130/0131); (2) den brukes i en
oppskrift som ER ferdig kildebelagt i pipelinen (PUBLISERT-status der) men som ennå ikke er lagt til
live-katalog-allowlisten (ADR 0157) – f.eks. Avokado i guacamole. Uten disse sjekkene ville admin
kunne slette noe en annen ingrediens/oppskrift stille avhenger av.

## Beslutning

1. **`deletable` avhenger aldri av opprinnelse, men av to universelle, konkrete kriterier.**
   `buildIngredientAdminExtras` mister `isCatalog`-parameteren. Ny delt, ren funksjon
   `ingredientDeletability` (i `apps/web/src/lib/ingredient-admin-data.ts`, brukt av BÅDE
   admin-tilleggene og selve slett-handlingen – server-siden stoler ikke på en forhåndsberegnet
   UI-verdi) regner ut: `unused` (ikke i noen live-oppskrift) OG ikke en aktiv datalån-utlåner OG
   ikke i en pipeline-publisert-men-ikke-live-allowlistet oppskrift. `resolveIngredientStorageId`
   (identitet for ekte uuid-er) brukes ubetinget til å bygge bro mellom fixture-id og lagrings-id.
2. **Nytt permanent slett-overlegg for katalog-ingredienser**: `ingredient_admin_state`
   (`ingredient_key text primary key, created_at timestamptz`). Speiler `recipe_admin_state` (ADR
   0085): katalogen bygges fra committede fixtures den ikke kan redigere direkte, så sletting av en
   katalog-ingrediens lagres som én overleggspost i stedet for en radsletting. Radens blotte
   eksistens betyr slettet – kun én tilstand finnes, så ingen egen `state`-kolonne. `ingredient_key`
   er ALLTID fixture-/korpus-id-en (f.eks. «ing-mvt-yoghurt»), samme id katalogen selv nøkler på.
   Overlegget er permanent (ingen gjenoppretting fra flaten), akkurat som oppskriftenes `deleted`.
   Upsert bruker `ignoreDuplicates` – et nytt slettforsøk av en allerede slettet ingrediens skyver
   ikke `created_at` fremover.
3. **`loadPublishedIngredients()` filtrerer bort slettede id-er** (`excludeDeletedIngredients`, ren
   funksjon) før visningsoverlegg. Både ingrediens-lista (`/ingredienser`) og detaljsiden bruker
   denne per-forespørsel-varianten, så en slettet katalog-ingrediens forsvinner umiddelbart fra
   begge. **`getLiveIngredients`/`getLiveIngredientDetail` (`apps/web/src/data/live-ingredients.ts`)
   filtrerer NÅ OGSÅ bort slettede id-er** (slettede fixture-id-er mappet til lagrings-id): disse
   leser `ingredients`-tabellen direkte og brukes av søk, ingrediens-listens «kun-live»-oppføringer og
   detaljsidens live-fallback – uten dette filteret ville en katalog-ingrediens som får sin
   databaserad gjenskapt (f.eks. av `seed:published-corpus`, som IKKE er allowlist-bevisst) vist seg
   igjen via disse stiene selv om den fixture-drevne katalogen fortsatt korrekt utelot den. Den
   synkrone seed-katalogen (`publishedIngredients`, brukt av søk sin fulltekstindeks, handleliste og
   «hva kan jeg lage») leser IKKE Supabase og filtreres derfor ikke – se «Kjente begrensninger» under.
4. **`deleteUnusedIngredient`-handlingen** løser alltid opp `ingredientId` til lagrings-id, bruker
   `isFixtureId` (ikke en løsere `!isUuid`) til å avgjøre katalog-opphav, og kjører den samme
   `ingredientDeletability`-sjekken server-autoritativt. For katalog-opphav skrives overlegget FØRST
   (det er overlegget som faktisk skjuler ingrediensen) og radslettingen er deretter beste-innsats
   (tolerant for alle feil – ingrediensen kan mangle egen rad, eller et tidligere forsøk kan alt ha
   fjernet den) – slik kan en feilende radsletting aldri etterlate en «mislykket sletting» som likevel
   er usynlig for brukeren. For rene live-ingredienser (allerede uuid, aldri vist fra katalogen): kun
   radsletting, som før. Én Supabase-klient gjenbrukes for begge repositoryene i handlingen.
5. **UI-teksten er ærlig, ikke unntaksbasert.** «Er en del av det innebygde ingredienssettet og kan
   ikke slettes herfra» er borte for godt. En ubrukt ingrediens som IKKE kan slettes (utlåner/pipeline-
   kø) får i stedet en konkret forklaring: «Den trengs likevel fortsatt et annet sted (...), så den kan
   ikke slettes ennå» – aldri en påstand om at den er spesiell/innebygd.
6. **Engangsopprydding (denne PR-en):** Yoghurt (`ing-mvt-yoghurt`) og Pico de gallo
   (`ing-pico-de-gallo`) er slettet via mekanismen over – utført som en manuell, éngangs skriveoperasjon
   direkte mot dev-Supabase (samme repository-kode som handlingen bruker, kjørt via `tsx` fra
   `packages/repository`), IKKE kodet inn som en migrasjon/seed. Verifisert over PostgREST (radene er
   borte fra `ingredients`, til stede i `ingredient_admin_state`) og direkte mot de faktiske
   produksjonsfunksjonene (`loadPublishedIngredientBySlug`/`loadPublishedIngredients` returnerer
   ingen treff for dem; øvrige ingredienser, f.eks. «Egg», er upåvirket). De øvrige katalog-
   ingrediensene er urørt.

## Konsekvenser

- Ingen ingrediens kan noensinne igjen vises som «innebygd, kan ikke slettes» – sletting avhenger nå
  av to konkrete, universelle kriterier (i bruk / aktiv utlåner / ventende publisering), ikke av
  hvor ingrediensen kom fra.
- Katalog-/korpus-mekanismen (Matvaretabellen + pipeline-utkast som deterministisk kilde for nærings-
  /miljø-/velferds-/prisdata, ADR 0133/0142/0157) er UENDRET – kun slettbarheten er rettet. Dette er
  bevisst: den mekanismen leverer prinsipp 9s krav om deterministiske, kildebelagte tall, og er ikke
  hva denne henvendelsen gjaldt.
- En slettet katalog-ingrediens som en FRAMTIDIG oppskrift refererer, og som IKKE ble fanget av
  `ingredientDeletability`-sjekkene over (f.eks. fordi den kun brukes i en oppskrift som ennå er i
  `draft`/`needs_review`-status i pipelinen, ikke `published`), vil IKKE automatisk gjenoppstå –
  overlegget er permanent, akkurat som en slettet oppskrift. Pipelinen må da kildebelegge en ny
  ingrediens (ny id) eller admin må bevisst fjerne overleggsraden i databasen (et rått databasegrep –
  ingen UI-vei ennå). Samme modenhetsnivå som oppskriftenes `deleted`-tilstand (som heller ikke kan
  gjenopprettes fra flaten); flagget som kjent begrensning, ikke løst her.
- **Yoghurt-tilfellet konkret:** «Yoghurt naturell» (`ing-yoghurt`, et pipeline-utkast for den ennå
  upubliserte oppskriften tzatziki) har et deklarert datalån FRA «Yoghurt» (`ing-mvt-yoghurt`,
  `packages/matvaretabellen/src/ingredientDataBorrows.ts`). Lånet er IKKE fjernet (å fjerne det ville
  gjort «Yoghurt naturell» heilt uten nærings-/tetthetsdata i stedet for korrekte tall med en død
  kildelenke – et bytte til noe verre). Selve næringstallene fortsetter å beregnes riktig (de hentes
  fra den urørte Matvaretabellen-fixturen, ikke fra `ingredients`-raden), men «lånt fra Yoghurt»-
  lenken på «Yoghurt naturell»s side vil 404 DERSOM tzatziki noensinne blir ferdig kildebelagt og
  publisert. Siden tzatziki har flere blokkerende review-saker og ikke er i nærheten av publisering,
  er dette en sovende, dokumentert kant – ikke en aktiv feil. Skulle det skje: gjenopprett Yoghurt,
  eller kildebelegg «Yoghurt naturell» på nytt direkte mot Matvaretabellen.
- **Kjente begrensninger (bevisst ikke løst i denne PR-en):**
  - Den synkrone seed-katalogen (søk sin fulltekstindeks, handleliste, «hva kan jeg lage») leser ikke
    Supabase og kan derfor fortsatt vise en slettet ingrediens permanent (ikke bare «til neste
    deploy» – ingenting i en deploy endrer denne konstanten) inntil katalogen selv blir DB-drevet.
    Samme kompromiss som ADR 0142 aksepterte bevisst for disse sekundære flatene.
  - `seedPublishedCorpus`/`seedMatvaretabellenTestImport` (de manuelle, workflow-dispatch-only
    dev-seed-skriptene) er ikke allowlist-/overlegg-bevisste: de skriver ubetinget ALLE korpus-/
    utkast-ingredienser på hver kjøring. En framtidig manuell reseed KAN derfor gjenskape
    `ingredients`-raden for en slettet ingrediens. Dette er nå ufarliggjort på LESESIDEN (både
    `published-ingredients.ts` og `live-ingredients.ts` filtrerer den bort uansett), men selve
    skriveoperasjonen er ikke gjort allowlist-bevisst i denne PR-en – en gjenskapt rad er en
    forbigående, usynlig biprodukt, ikke et nytt sikkerhetsproblem.
  - Sletting av en katalog-ingrediens rydder IKKE opp tilhørende admin-overlegg på andre tabeller
    (datalån, kildedyr, visningsnavn, hull-hint, admin-bevis, bilder) – de blir stående, usynlige og
    uskadelige (ingen fremmednøkkel), men ikke fjernet. Samme gjelder de øvrige admin-handlingene på
    ingredienssiden (lagre datalån/kildedyr/visningsnavn/hull-hint): de sjekker ikke slett-overlegget
    før de skriver, så et kappløp mellom to admin-faner kan skrive ny admin-metadata for en akkurat
    slettet ingrediens.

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
- **`deletable` = kun `unused`** (uten utlåner-/pipeline-kø-sjekk): vurdert først, forkastet etter
  gjennomgang – ville latt admin slette en aktiv datalån-utlåner eller en ingrediens en ferdig
  kildebelagt (men ikke ennå live-allowlistet) oppskrift trenger, med en permanent, stille konsekvens.
- **Gjøre `seedPublishedCorpus`/`seedMatvaretabellenTestImport` allowlist-/overlegg-bevisste** (så en
  reseed aldri kan gjenskape en slettet rad i utgangspunktet): vurdert, utsatt. Leseside-filtreringen
  (`published-ingredients.ts` + `live-ingredients.ts`) gir samme brukersynlige garanti med mindre
  endring; å gjøre seed-skriptene selv bevisste er en større, uavhengig oppgave (samme type endring
  som ADR 0157 gjorde for oppskrifter) som kan tas separat om/når reseed av ingredienskorpuset faktisk
  blir en gjentakende operasjon.
