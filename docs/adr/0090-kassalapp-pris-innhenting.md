# ADR 0090: Kassalapp-prisinnhenting i acquire-gaps (best-effort, blokkerer ikke)

Status: akseptert (delvis revidert av ADR 0165 og ADR 20261226-sdbw: bare kuraterte varer prises automatisk)
Dato: 2026-06-16

> **Revidert av ADR 0165 (2026-07-04):** designvalget «Typisk spenn beregnes IKKE her» gjelder nå kun
> det kuraterte EAN-sporet. For det UKURATERTE navne-søket bygger `runPriceAcquire` båndet fra
> treffene den allerede har hentet (uten ekstra kall), så gap-fyll-/auto-pris får et «typisk spenn»
> med Kassalapp som kilde.

Relatert: ADR 0078 (kr/porsjon-estimat fra Kassalapp – pris som faktatall, ikke skår), ADR 0079/0080
(live prisinnhenting + kuratert mapping/typisk spenn), ADR 0076 (acquire-gaps før kanonisering),
ADR 0088 (innhentingen matcher på det norske ingrediensnavnet), ADR 0089 (fullstendighets-gate;
pris/økotoks/dyrevelferd er best-effort og gater IKKE), ADR 0055 (kilderegisteret), ADR 0051
(kildepolicy).

## Kontekst

Prisbevis (Kassalapp) fantes allerede som et committet snapshot for de PUBLISERTE oppskriftene
(ADR 0079/0080), hentet manuelt via `acquire-kassalapp-price`/`acquire-kassalapp-pricelist` over den
kuraterte ingrediens→produkt-mappingen (`ingredientMap.ts`). Men auto-innhentingen `acquire-gaps`
(ADR 0076/0088) – som henter ernæring + miljø + biodiversitet for NYE basisvarer rett før
kanoniseringen – hentet ikke pris. Nye ingredienser fikk derfor aldri en pris automatisk; prislista
måtte fylles for hånd i etterkant.

Forutsetningene for live henting er nå på plass i kjøremiljøet: `KASSALAPP_API_TOKEN` er satt og
egress til kassal.app fungerer (status 200). Det gjør det naturlig å hente pris i samme løkke som de
andre dimensjonene – men pris må behandles helt annerledes enn kjernedimensjonene.

## Beslutning

`acquire-gaps` henter pris som et **BEST-EFFORT-steg per ingrediens**: når en ingrediens er hentet
eller finnes fra før, forsøkes en fersk butikkpris (NOK/kg) fra Kassalapp, og ved treff legges
`pris (kr X/kg)` til radens `dimensions`.

### Best-effort, aldri blokkerende (kjernebeslutningen)

Pris er en **best-effort-dimensjon** (ADR 0089) og er IKKE en del av fullstendighets-gaten. Den
påvirker ALDRI om en oppskrift slipper forbi kanoniseringen:

- Pris kan ALDRI sette `needsReview` eller endre en rads `outcome` til noe som krever manuell
  vurdering. Den legger bare (ved treff) en dimensjon til en rad som uansett ble hentet/toppet opp.
- Mangler nøkkel/egress, finnes ingen produkt-treff, eller feiler nettverket (401/429/«host not in
  allowlist»), er resultatet et **skadefritt hopp**: et kort, ikke-blokkerende notat i rapporten, og
  INGENTING skrevet. Vi fabrikkerer aldri priser.
- Fullstendighets-gaten (ADR 0089) og `ingredientReadiness.ts` er IKKE rørt – pris inngår ikke i
  «kjerne-komplett» (ernæring + masse + miljø).

### Gjenbrukbar runner (samme form som de andre dimensjonene)

Ny `runPriceAcquire` i `@etisk-mat/public-data` (`kassalapp/acquireRunner.ts`) speiler
`runNutritionAcquire`/`runEnvironmentAcquire`:

- **Injiserbar `fetch` + `apiToken` + `base` + `env`** (tester går offline; live bruker global fetch
  og nøkkelen fra miljøet), `dryRun`, og `fixturesDir` (default: pakkens egne `fixtures/`).
- **Matching:** finnes ingrediensen i den kuraterte mappingen, brukes det pinnede EAN-oppslaget med
  navne-søk (filtrert på `match`) som reserve; ellers et rent navne-søk. Av de konverterbare treffene
  velges DETERMINISTISK den laveste gyldige NOK/kg (beste tilgjengelige pris) – samme regel som
  batch-skriptet (ADR 0080).
- **Omregning:** gjenbruker `productToPricePerKg`/`resolveProductWeight` (ren, ADR 0078). Tetthet/
  gram-per-stykk hentes IKKE i runneren (ingen matvaretabellen-avhengighet i runtime) – de injiseres
  av kalleren. I `acquire-gaps` utledes de fra den matchede matvarens porsjonsdata
  (`resolvePortionMassFacts`, samme kilde som masselaget), så volum-/stykkvarer (melk, olje, egg)
  også kan prises. Uten dem hoppes slike varer trygt over (gjetter ikke).
- **Lagring:** skriver/oppdaterer én rad i prisliste-snapshotet
  (`fixtures/kassalapp-price-selection.json`), validert mot `KassalappPriceSelection`. Rad-formatet er
  identisk med CLI-/batch-skriptene, så de tre innhentingsveiene er kompatible. Allerede prisede
  ingredienser hoppes over (ingen duplikat, ingen unødig kall).

### Provenans og restriksjon

Prisbeviset bærer Kassalapp-kilden (`src-kassalapp`, `EvidenceItem.dimension = "price"`,
`valueUnit = "nok"`, `valueBasis = "per_kg"`, attribusjon kreves der pris vises). Identifiserende
API-bruk (Bearer-token + identifiserende User-Agent). `src-kassalapp` var opprinnelig
`allowedUse: restricted` (2026-06-14) og ble **hevet til `allowedUse: full` 2026-06-15** (ADR 0078)
fordi repo-eier behandler prosjektet som ikke-kommersielt. **Det ikke-kommersielle forbeholdet står
fortsatt:** gratis-tilgangen tillater ikke kommersiell bruk, så `allowedUse` MÅ revurderes (betalt
tilgang) før en eventuell kommersialisering. Denne innhentingen er for det ikke-kommersielle
hobbyprosjektet. Se `docs/source-policy/reviews/kassalapp.md`.

## Hvordan pris konsumeres nedstrøms (fra undersøkelsen)

Pris ER allerede koblet helt ut til brukerflaten – dette steget fyller bare grunnlaget automatisk:

- **Skåringslaget:** `estimateRecipePricePerServing` (`@etisk-mat/scoring`, `recipePrice.ts`) summerer
  `price`-`EvidenceItem` (per_kg) vektet etter løst masse, delt på porsjoner. Eksplisitt «ikke en
  skår» (ADR 0078/0036).
- **Bevis-broen:** `kassalappPriceEvidenceByIngredientId` (`priceList.ts`) bygger prisbevis fra
  snapshotet. Web-appen (`apps/web/src/lib/recipe-data.ts`) mater dem inn i
  `estimateRecipePricePerServing` og viser `pricePerServingNok` («≈ X kr per porsjon») i `RecipeDetail`.
- **Ingrediens-sidene:** `ingredient-price.ts` viser kr/kg + «typisk spenn» + «Sist sjekket» per
  ingrediens fra samme snapshot.

**Gjenstående gap (flagget):** web-appen leser prisbevisene fra det MODUL-INNLASTEDE snapshotet
(`kassalappPriceSelection`), som bygges ved prosess-start. Priser som `acquire-gaps` skriver i en
pipeline-kjøring, vises derfor først etter en ny innlasting/bygg (samme livssyklus som de andre
auto-hentede fixturene: ernæring/miljø committes og lastes på nytt). Dette steget leverer
**innhentingen** (prisbeviset lagres i korpuset); selve fersk-oppdateringen av visningen følger den
vanlige commit-/bygg-syklusen og er ikke en del av denne ADR-en.

## Konsekvenser

- Nye basisvarer kan nå få en pris automatisk i samme løkke som de andre dimensjonene, uten et eget
  manuelt steg – men pris forblir ærlig valgfri: ingrediensens dekning er like god uten den.
- `@etisk-mat/worker` får en ny avhengighet til `@etisk-mat/public-data` (runtime kun `domain` + zod;
  ingen sirkulær import). Tester kjører offline (injisert fetch); uten nøkkel hopper steget grasiøst
  over med et klart notat.
- Pris kan ALDRI parkere eller blokkere en oppskrift – det ville (per ADR 0089) parkert nesten alt,
  siden mange varer mangler en konverterbar pris.

## Designvalg fra kritisk gjennomgang

- **Av når ingen nøkkel finnes.** `priceEnabled` er på som standard kun når en nøkkel finnes
  (token-arg eller `KASSALAPP_API_TOKEN`); ellers av. Uten nøkkel gjør runneren uansett ingen kall –
  dette unngår bare et unødvendig forsøk og et støyende notat per ingrediens.
- **Tetthet/gram-per-stykk fra den matchede matvaren, ikke en ny avhengighet.** Runneren tar dem som
  injiserte tall, så `@etisk-mat/public-data` slipper en runtime-avhengighet til Matvaretabellen.
  `acquire-gaps` har allerede den matchede `ApiFood` og utleder massemålene med samme funksjon som
  masselaget – én kilde til sannhet.
- **Deterministisk pris-valg (laveste gyldige NOK/kg).** Samme regel som batch-skriptet (ADR 0080),
  så de tre innhentingsveiene gir sammenliknbare snapshot-rader.
- **«Typisk spenn» beregnes IKKE her.** Båndet (ADR 0080) krever ekstra søk per ingrediens og er en
  batch-/visningskvalitet; auto-innhentingen skriver bare hovedtallet (kr/kg). Båndet kan fylles av
  batch-skriptet ved behov.
