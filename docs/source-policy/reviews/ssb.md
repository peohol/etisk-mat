# Kildevurdering og beslutning: Statistisk sentralbyrå (SSB) – pris

> **Beslutningsprotokoll.** SSBs åpne statistikk-API er **menneskelig godkjent** av repo-eier som
> kilde for `price` (`approved + full`). Dette dokumentet er både beslutningsgrunnlaget og protokollen.
> Kilden gir **prisnivå/-utvikling** (konsumpris/prisindeks), ikke presise butikkpriser per ingrediens.
> **Ingen live henting har skjedd ennå:** det krever et separat infra-steg (egress-allowlist, se under).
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

## ⚠️ Forutsetning for live henting: egress-allowlist (infra, ikke kode)

Godkjenning (governance) og **nett-tilgang** (miljøkonfig) er to forskjellige ting. Per nå er
`data.ssb.no` **ikke** i kjøremiljøets egress-allowlist, så et forsøk på henting svarer
`403 Host not in allowlist`. **Repo-eier må legge til verten** før data kan hentes:

- `data.ssb.no`

Dette gjøres i miljøoppsettet for Claude Code på web (ikke i repoet) – se
<https://code.claude.com/docs/en/claude-code-on-the-web>. Inntil da er kilden **registrert og
godkjent**, men ingen verdier er hentet eller publisert.

## Besluttet `allowedUse`

- **`full`** for `price` (NLOD/CC BY 4.0 tillater det, med kildeangivelse). Andre dimensjoner: ikke
  godkjent.

## Caveats

- Gir **prisnivå/-utvikling** (konsumpris/prisindeks), ikke presise butikkpriser per ingrediens –
  egnet til å forankre/justere prisanslag, ikke som fasit per vare.
- SSB-attribusjon kreves i brukerrettet tekst.
- Live henting forutsetter egress-allowlisting (se over); ingen henting har skjedd ennå.

## Kort konklusjon

- **Status:** `approved + full` for `price` (besluttet 2026-06-14).
- **Bruk:** prisnivå/-utvikling som grunnlag for pris-dimensjonen, med kildeangivelse til SSB.
- **Neste steg (krever repo-eier):** legg `data.ssb.no` i egress-allowlist → kontrollert henting av
  utvalgte prisserier → koble inn i pris-dimensjonen.
