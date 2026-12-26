# ADR 0157: Live-katalog-allowlist – kun kalibrerte oppskrifter projiseres

- Status: Vedtatt
- Dato: 2026-07-03
- Kontekst-arv: ADR 0133 (dev-seed av publisert korpus), ADR 0141–0143 (web leser live fra DB),
  ADR 0156 (publisert-kilde vs. projeksjon + katalognullstilling).

## Kontekst

ADR 0156 kartla to-kilde-modellen: den committede pipeline-køen (`data/pipeline/`) er KILDEN for
«publisert» (og samtidig integrasjonstest-fixtures + seed-kilde + provenans, altså **permanent**),
mens Supabase-tabellen `recipes` er en **projeksjon** bygd av `seed:published-corpus`. Fase 2-
nullstillingen (2026-07-02) tømte kun projeksjonen (DB) – ikke kilden. Derfor lå det fortsatt ~17
oppskrifter med `status: "published"` igjen i fil-køen fra før kalibreringen.

Problemet: `seed:published-corpus` projiserer **alle** publiserte oppskrifter fra køen. En hvilken
som helst framtidig seed-kjøring ville dermed gjenopplive de 17 gamle «spøkelses»-oppskriftene i
live-katalogen – stikk i strid med målet «bygg katalogen på nytt med kun kalibrert kvalitet». Vi
kan ikke bare slette fil-køens oppskrifter: de er load-bearing integrasjonstest-fixtures + seed-
kilde + provenans (ADR 0156 forkastet fysisk arkivering fordi det brøt 17 tester).

Vi trengte derfor en **durabel** mekanisme som styrer HVA som er live, uten å røre kilden.

## Beslutning

En versjonert **live-katalog-allowlist**: `data/pipeline/live-catalog-allowlist.json`.

```json
{ "description": "…", "recipeIds": ["recipe-…", "…"] }
```

- **Leseren** (`seed:published-corpus`): `seedPublishedCorpus`/`preparePublishedCorpusSeed` tar nå en
  valgfri `allowlist`. `runPublishedCorpusDevSeed` laster den fra disk
  (`loadLiveCatalogAllowlist`) og projiserer **kun** oppskrifter hvis (opprinnelige) id står på
  listen. Mangler fila, er den **fail-closed**: tomt sett → ingen oppskrifter projiseres (aldri
  «alle»), slik at et stray seed-kjør ikke kan gjenopplive spøkelser.
- **Avstemming (allowlisten er AUTORITATIV, ikke bare et upsert-filter):** når en allowlist er i bruk,
  **sletter** seeden i tillegg oppskrifter som ligger i databasen men ikke lenger står på listen. Uten
  dette holdt fail-closed-garantien kun mot en nettopp tømt database – en standalone seed uten
  forutgående reset (`seed-published-corpus-dev.yml`), eller en id fjernet fra listen, ville etterlatt
  spøkelses-oppskrifter live (Codex-review, PR #468). Sletting cascader til
  `recipe_ingredients`/`-steps`/`scores` (samme FK-er som reset-skriptet). Uten allowlist (`undefined`)
  rører seeden ikke eksisterende rader – da er den bevisst additiv (tester/verktøy som seeder hele køen).
- **Skriveren** (pipelinen): når en oppskrift faktisk **publiseres** – enten automatisk i
  publiseringssteget (`pipeline` review-steg) eller når admin godkjenner en `needs_review`-kandidat
  (`apply-recipe-reviews`) – legger workeren id-en til allowlisten
  (`appendToLiveCatalogAllowlist`, idempotent, sortert). Dermed flyter hver NY kalibrert publisering
  automatisk til live, mens de gamle spøkelsene forblir utenfor (de går aldri gjennom
  publiseringssteget på nytt).
- **Ingrediens-korpuset** (FK-grunnlaget, Matvaretabellen + utkast) filtreres IKKE – kun oppskrifter
  gates. Ingredienssidene er korpus-uavhengige (ADR 0133-arv) og skal fortsatt vise data.

Startverdi: **tom liste** – live-katalogen er bevisst tom etter Fase 2-nullstillingen, og fylles
etter hvert som repo-eier løser review-køen og publiserer kalibrerte oppskrifter.

## Konsekvenser

- **Durabelt og versjonert:** «Hva er live» er nå en eksplisitt, sporbar avgjørelse i git, ikke en
  operativ disiplin («ikke kjør full seed»). En seed kan kjøres når som helst uten å dra spøkelser
  med seg.
- **Ingen sletting av kilde/fixtures:** fil-køen (tester + provenans) er urørt; allowlisten er et
  rent projeksjonsfilter (samme ånd som ADR 0156s admin-visningsfiks).
- **Selvvedlikeholdende:** publiseringsstegene fyller allowlisten, så den normale flyten
  (import → review → publiser) når live uten manuelle steg.
- **Fail-closed:** en manglende/ødelagt allowlist gir tom katalog, ikke en resurrektion av alt
  publisert – tryggeste feilmodus.
- Verktøyene `inspect-dev-corpus` og seed-loggen speiler nå allowlisten, så det er synlig hvor mange
  oppskrifter som faktisk projiseres.

## Alternativer vurdert

- **Fysisk arkivering av fil-køen** (flytte gamle oppskrifter ut): forkastet i ADR 0156 (brøt 17
  load-bearing tester).
- **Løpende GC/auto-opprydding** av projeksjonen: forkastet i ADR 0156 (spøkelsene var et
  engangsartefakt av den manuelle nullstillingen, ikke en drifts-tilbakevendende feil).
- **«Ikke kjør full seed» som operativ regel:** for skjør – én glemt seed-kjøring gjenoppliver alt.
  Allowlisten gjør garantien durabel i stedet for avhengig av disiplin.

## Tillegg 2026-12-26: underoppskrifter og oppskrifter som er holdt tilbake (#775)

Guacamole var klar, mens pico de gallo, som den bruker, var holdt tilbake. «Gjør synlig» på guacamole ville
gjort begge offentlige, fordi allowlisten bare ble sjekket for retten det ble trykket på.

- **Én regel:** `catalogReadiness` i `packages/domain`. En oppskrift er klar for katalogen når den er publisert
  med avklart antall porsjoner, siste kjøring slapp den gjennom, og den står på allowlisten, og når det samme
  gjelder hver underoppskrift, også nøstede. «Gjør synlig», adminsidene og full seed bruker den.
- **«Holdt tilbake» leses av kandidaten** (`heldRecipeIds`). `status` i oppskriften blir stående på `published`
  når en eldre oppskrift kjøres på nytt og stopper.
- **Allowlisten betyr «sluppet gjennom kontrollen».** Pipelinen fører fortsatt opp retten når den selv er godkjent,
  også når underoppskriften venter. Retten blir da klar av seg selv når underoppskriften blir det, uten en
  venteliste som må holdes i takt.
- **Full seed** skriver ikke en oppskrift som er holdt tilbake eller venter, men lar versjonen som alt ligger i
  databasen, stå. Bare oppskrifter som ikke står på allowlisten, slettes.
- **Forhåndsvisningene** i admin og agentkøen (`loadRecipeViewer`) regner ut retten med alle oppskriftene i fil-køen,
  også dem som er holdt tilbake. Før ble en underoppskrift ikke regnet med der, så miljøskåren til guacamole
  ble vist som 64,2 mot 65,5 i kjøringen.
- **`link_subrecipe` kan bruke en underoppskrift som er holdt tilbake**, bare ikke et utkast. Da blir retten regnet
  ut i samme kjøring, og regelen over hindrer at den vises for tidlig.

## Tillegg 2026-12-26: en ren omregning endrer ikke plassen

`codeFix` kan bestille ferdige oppskrifter på nytt (ADR 20261226-d56f punkt 8). Kjøringen i PR 814 førte da opp
coleslaw, eggerøre, krydret tomatsuppe og ovnsbakte rotgrønnsaker, som er holdt utenfor katalogen med vilje.

- **En ferdig oppskrift som bare regnes ut på nytt** (`codeFix`, eller `reassess` etter en formelendring), beholder
  plassen den hadde på eller utenfor lista. Kandidaten merkes med `keepsCatalogPlacement` når kjøringen starter.
  Merket gjelder til oppskriften er publisert igjen, også om den blir holdt tilbake underveis.
- **Uendret:** en ny oppskrift, og en eldre som får løst det som manglet (`apply-review-issues`), føres opp når
  den slippes gjennom kontrollen. Slik kom blant annet tabbouleh og gulrotsuppe inn i katalogen.
