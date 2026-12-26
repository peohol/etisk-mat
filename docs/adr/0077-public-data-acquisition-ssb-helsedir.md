# ADR 0077: Innhenting fra offentlige data – SSB (pris) og Helsedirektoratet (scoring_methodology)

- Status: Akseptert
- Dato: 2026-06-14
- Relatert: ADR 0051 (kildepolicy/crawling), ADR 0055 (kilderegisteret), ADR 0073
  (innhentingsagent for ernæring – mønsteret), ADR 0074 (innhentingsagent for miljø). PR #176
  godkjente begge kildene i registeret (governance); denne ADR-en åpner selve datakranen.

## Kontekst

PR #176 oppgraderte to nye kilder til `approved + full` i kilderegisteret:

- **SSB** (`src-ssb`) for `price` – PxWebApi på `data.ssb.no`, NLOD/CC BY 4.0.
- **Helsedirektoratet** (`src-helsedir-kostrad`) for `scoring_methodology` – Innholdstjeneste-API-et
  på `api.helsedirektoratet.no/innhold`, NLOD.

Det var ren governance-godkjenning: «ingen live henting har skjedd ennå». Denne ADR-en henter
faktisk dataen, etter samme mønster som ernærings-/miljø-innhentingen (ADR 0073/0074): et tynt
nettverkslag, rene/offline kjernefunksjoner, og et committet, attribuert, hashet snapshot. Begge
kildene gir **referanse-/metodisk grunnlag** (prisnivå per matvaregruppe; normative kostråd) – ikke
per-ingrediens-tall.

Begge kildene bor i én ny pakke, `@etisk-mat/public-data`, fordi de deler natur: kontrollert henting
fra norske offentlige åpne-data-API-er med NLOD/CC BY-attribusjon.

## Beslutning

### 1. SSB pris: hentet LIVE, committet snapshot (tabell 14700)

`src/ssb/api.ts` (`fetchKpiFoodGroups`) er det ENESTE laget som gjør et nettverkskall for pris. Det
POST-er en eksplisitt PxWebApi-spørring (identifiserende User-Agent) mot **tabell 14700**
(«Konsumprisindeks, etter vare- og tjenestegruppe»). Vi oppdaget at den eldre tabell 03013 ble
**avsluttet 10.02.2026** og erstattet av 14700 – så vi henter fra den vedlikeholdte tabellen.

- `src/ssb/jsonStat.ts` er en ren parser for SSBs JSON-stat2-format (den eneste tolkningen av den
  flate, rad-major `value`-arrayen). Den finner varegruppe-dimensjonen generisk (den i `id` som
  verken er tids- eller metrikk-rollen), så den virker for både 14700 (`VareTjenesteGrp`) og den
  gamle 03013 (`Konsumgrp`). Manglende celler (`status`) blir `null`, ikke 0.
- `src/ssb/buildSnapshot.ts` bygger en validert `SsbPriceSnapshot`: én rad per matvaregruppe med
  **prisnivå** (konsumprisindeks, referanseår = 100), **utvikling** (12-måneders endring) og
  **forbruksvekt** (promille), pluss `_meta` med kilde, lisens, attribusjon, eksakt spørring,
  `retrievedAt`, SSBs `updated` og en reproduserbar `snapshotHash`.
- Vi henter et **kuratert utvalg**: totalindeks (kontekst), matvarer (01/01.1) og de ni
  matvare-undergruppene 01.1.1–01.1.9. Ikke en fullimport (schema-taket = 50 rader).
- CLI: `pnpm --filter @etisk-mat/public-data acquire-ssb-price [--dry-run]`. Første henting:
  måned 2026M05.

SSBs egne etiketter gjengis **uendret** (NLOD-krav). Skåringen forblir offline/reproduserbar – live
henting skjer KUN i CLI-en, provenansen ligger i den committede hashen.

### 2. Helsedirektoratet: nøkkel-gated klient, klar til bruk – ingen data fabrikkeres

Innholdstjeneste-API-et er et Azure API Management-endepunkt som krever en **abonnementsnøkkel**
(`Ocp-Apim-Subscription-Key`). Et kall uten nøkkel svarer `401 «missing subscription key»`.
Nøkkelen er en hemmelighet og legges ALDRI i repoet (CLAUDE.md).

`src/helsedir/api.ts` (`fetchInnhold`) leser nøkkelen fra miljøet
(`HELSEDIR_SUBSCRIPTION_KEY`) og kaster en forklarende `MissingHelsedirKeyError` uten nøkkel – uten
å gjøre et nettverkskall, og uten å finne på data. CLI-en `acquire-helsedir` forklarer nøyaktig hva
repo-eier må gjøre (registrere bruker på `utvikler.helsedirektoratet.no`, abonnere, sette miljø-
variabelen) og gjør ellers ÉN røyktest-henting. Selve mappingen kostråd/referanseverdier →
metodisk grunnlag for helseskår er et eget, senere steg (krever modellbeslutning om hvordan
normativt innhold vektes inn).

### Hvorfor ikke en pris-skår nå

`price` er en helt ny dimensjon uten skåringsformel. SSB gir **prisnivå/-utvikling per
matvaregruppe**, eksplisitt «ikke presise butikkpriser per ingrediens». Å presse dette inn i
per-ingrediens-`EvidenceItem` eller en skåringsformel nå ville være å finne på en modell. Vi stopper
derfor ved det kildebelagte, validerte, hashede snapshotet (grunnmuren), og lar pris-formelen være en
egen, versjonert beslutning (jf. det versjonerte formel-prinsippet). Ingen endring i `packages/domain`.

## Konsekvenser

- **Pris-dimensjonen har nå sin første kildebelagte data:** SSBs matvarepriser per gruppe for siste
  måned, committet med full provenans og reproduserbar hash. 12-måneders endring (2026M05) viser
  f.eks. fisk +6,5 %, grønnsaker +6,0 %, kjøtt +5,0 %, mens sukker/sjokolade falt 2,6 %.
- **Datakranen er gjenåpnbar:** `acquire-ssb-price` kjøres på nytt for å oppdatere til en ny måned
  (snapshotet og hashen endres med dataen; `retrievedAt` oppdateres).
- **Helsedir er klart, men blokkert på én repo-eier-handling:** skaff en abonnementsnøkkel og sett
  `HELSEDIR_SUBSCRIPTION_KEY`. Inntil da hentes ingen data; koden feiler trygt og forklarende. Dette
  er dokumentert i `.env.example`, runbooken og kilde-review-doc-en.
- **Ny pakke `@etisk-mat/public-data`** med 17 tester (parser-matematikk, snapshot-validering +
  reproduserbar hash, injisert-fetch for begge klientene, nøkkel-gating).
- **Naturlige neste steg:** ratifisert/versjonert pris-formel som bruker SSB-nivå/-utvikling
  (kalibrering, ikke butikkpris per vare); Helsedir-mapping når nøkkel finnes; koble pris inn i
  oppskriftsaggregeringen; ev. AGRIBALYSE-/EPD-tillegg.
- Fortsatt ingen fri crawling (ADR 0051): to godkjente kilder, strukturerte fakta, attribusjon.

## Addendum 2026-06-26 (Helsedir: nøkkel på plass → første live metodikk-snapshot)

Repo-eier la inn `HELSEDIR_SUBSCRIPTION_KEY` i web-miljøet. Bekreftet ende-til-ende at nøkkelen
godtas (uten nøkkel svarer API-et `401`; med nøkkel `200`). Datakranen for Helsedirektoratet er nå
åpnet, etter samme mønster som SSB:

- **`src/helsedir/curated.ts`** definerer et lite, kuratert utvalg normative kostråd-/ernærings­-
  dokumenter (id + innholdstype + begrunnelse): metodologi-/kunnskapsgrunnlag for kostrådene,
  «Kostråd om fett», «Bærekraftig kosthold», «Norkost 3», «Kosthåndboken» og to ernærings­-
  retningslinjer. Utvides ved å føye til en linje – ingen annen kodeendring.
- **`src/helsedir/buildSnapshot.ts`** er en ren funksjon (INGEN nettverk) som normaliserer hentede
  listeoppføringer til validerte `HelsedirDocument`-rader (metadata gjengitt UENDRET, NLOD) og bygger
  en `HelsedirMethodologySnapshot` med `_meta` (kilde, lisens, attribusjon, `retrievedAt`, reproduserbar
  `snapshotHash`, `isFullImport: false`). Dokumentene sorteres på id, så hashen er stabil.
- **CLI:** `acquire-helsedir` henter nå default det kuraterte utvalget fra Innholdstjenesten og skriver
  `fixtures/helsedir-methodology-snapshot.json` (committet). `--path` beholdes som ad-hoc røyktest.
  Mangler en kuratert id i API-et, feiler skriptet høylytt (dropper aldri stille).

### Avgrensninger (bevisst)

- Snapshotet er en **provenans-/metodikkmanifest** – id, tittel, url, status, datoer og tema for de
  normative dokumentene. Det er IKKE per-ingrediens-tall, IKKE en skåringsformel, og fabrikkerer ingen
  vekter. Mappingen «normativt innhold → vekting i helse-skår» forblir et eget, versjonert
  modellsteg (jf. den opprinnelige beslutningen over).
- De eksakte nettsidene «Kostråd og næringsstoffer» (faglige råd) og «Referanseverdier for energi og
  næringsstoffer» finnes IKKE som diskrete ressurser i Innholdstjeneste-API-et; API-et eksponerer de
  underliggende retningslinjene/veilederne/rapportene. Referanseverdiene (NNR 2023) ligger transkribert
  i `packages/scoring/src/referenceIntake.ts` (ADR 0102) og hentes ikke herfra.
- Ny test-dekning: normalisering (verbatim + null-håndtering + feiler på manglende felt), hash-
  reproduserbarhet/rekkefølge-uavhengighet, og fixture-validering mot det kuraterte utvalget.

## Addendum 2026-12-26 (SSB: serie i stedet for én måned)

Snapshotet med én måned var ikke i bruk. Det er erstattet av konsumprisindeksen per måned for varegruppene
ingrediensene er koblet til (`ssb-price-index-snapshot.json`), som brukes til å justere gamle butikkpriser
([ADR 20261226-8ene](20261226-8ene-gamle-butikkpriser-justeres-med-ssbs-prisindeks.md)). 12-måneders endring og
forbruksvekt hentes ikke lenger.
