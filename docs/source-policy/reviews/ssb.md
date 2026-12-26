# Kildevurdering og beslutning: Statistisk sentralbyrå (SSB) – pris

> **Beslutningsprotokoll.** SSBs åpne statistikk-API er **menneskelig godkjent** av repo-eier som
> kilde for `price` (`approved + full`). Dette dokumentet er både beslutningsgrunnlaget og protokollen.
> Kilden gir **prisnivå/-utvikling** (konsumpris/prisindeks), ikke presise butikkpriser per ingrediens.
> **Kontrollert live henting er gjort** (ADR 0077): et committet, hashet snapshot av konsumprisindeks
> per måned og matvaregruppe (tabell 14700) ligger i `@etisk-mat/public-data`, og brukes til å justere gamle
> butikkpriser (ADR 20261226-8ene).
> Se `docs/source-policy/source-approval-policy.md` for flyten.

## Beslutning (protokoll)

- **Dato:** 2026-06-14
- **Beslutningstaker:** repo-eier (menneskelig review). «Vi kan forresten også bruke SSB sin API
  fritt, og dette tillater jeg også.»
- **Status:** `approved` + `allowedUse: full` for `allowedForDimensions: ["price"]`.
- **Kilde-id:** `src-ssb`.
- **Hva vi bruker:** offisiell norsk statistikk om **konsumpris og prisutvikling** (f.eks.
  konsumprisindeksen) som grunnlag for pris-dimensjonen.

## Grunnlag for godkjenning

- **Autoritativ norsk myndighetskilde** for offisiell statistikk; høy pålitelighet.
- **Lisens: NLOD/CC BY 4.0** – fri bruk, også kommersielt, med kildeangivelse. Trygt for en mulig
  kommersiell app.
- **Åpent, maskinlesbart API** (PxWebApi på `data.ssb.no`) – egnet for kontrollert, attribuert henting
  når nett er åpnet.

## Krav til bruk

- **Oppgi SSB som kilde** (kildeangivelse) i brukerrettet tekst der pristall/-utvikling vises.

## Avgrensning av godkjenningen

Gjelder **bare `price`**. **Ikke** godkjent for næring, miljø, dyrevelferd, oppskrifter eller
scoringmetodikk.

## Teknisk egnethet

- **API:** SSBs statistikk-API (PxWebApi, JSON-stat) på `https://data.ssb.no/api/`. Tabeller hentes
  per tabell-id med spørringer; egnet for kontrollert henting av utvalgte prisserier.
- **Henting:** når nett er åpnet gjøres en **kontrollert** henting (identifiserende User-Agent, kun
  strukturerte fakta, snapshot + `retrievedAt`/`snapshotHash`), aldri systematisk tømming.

## Egress-allowlist (infra) – åpnet

`data.ssb.no` er lagt i kjøremiljøets egress-allowlist, så kontrollert henting fungerer. Henting
gjøres via `pnpm --filter @etisk-mat/public-data acquire-ssb-price` (identifiserende User-Agent, kun
strukturerte fakta, snapshot + `retrievedAt`/`snapshotHash`); aldri systematisk tømming. Se runbook
`docs/runbooks/offentlig-data-innhenting.md`.

## Besluttet `allowedUse`

- **`full`** for `price` (NLOD/CC BY 4.0 tillater det, med kildeangivelse). Andre dimensjoner: ikke
  godkjent.

## Caveats

- Gir **prisnivå/-utvikling** (konsumpris/prisindeks), ikke presise butikkpriser per ingrediens –
  egnet til å forankre/justere prisanslag, ikke som fasit per vare.
- SSB-attribusjon kreves i brukerrettet tekst.

## Kort konklusjon

- **Status:** `approved + full` for `price` (besluttet 2026-06-14); kontrollert henting gjort (ADR 0077).
- **Bruk:** prisnivå/-utvikling som grunnlag for pris-dimensjonen, med kildeangivelse til SSB.
- **I bruk siden 26.12.2026:** gamle butikkpriser justeres med indeksen for nærmeste varegruppe og vises som
  «anslått» med SSB som kilde ([recipe-price@1.2.0](../../scoring/recipe-price-1.2.0.md)). Oppdater
  snapshotet (ny måned) ved å kjøre `acquire-ssb-price`.
