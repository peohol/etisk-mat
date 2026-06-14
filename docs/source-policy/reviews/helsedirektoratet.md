# Kildevurdering og beslutning: Helsedirektoratet – kostråd, næringsstoffer og referanseverdier

> **Beslutningsprotokoll.** Helsedirektoratets API er **menneskelig godkjent** av repo-eier som kilde
> for `scoring_methodology` (`approved + full`). Dette dokumentet er både beslutningsgrunnlaget og
> protokollen. Kilden gir **normativt/metodisk grunnlag** for helseskår – ikke rå ingrediensdata (det
> er Matvaretabellens rolle). **Ingen live henting har skjedd ennå:** det krever et separat infra-steg
> (egress-allowlist, se under). Se `docs/source-policy/source-approval-policy.md` for flyten.

## Beslutning (protokoll)

- **Dato:** 2026-06-14
- **Beslutningstaker:** repo-eier (menneskelig review). «Jeg tillater Helsedirektoratets API … Vi kan
  bruke det fritt til helsevurderingene så lenge vi følger kravene.»
- **Status:** `approved` + `allowedUse: full` for `allowedForDimensions: ["scoring_methodology"]`.
- **Kilde-id:** `src-helsedir-kostrad`.
- **Hva vi bruker:** Nasjonale faglige råd **«Kostråd og næringsstoffer»** og rapporten
  **«Referanseverdier for energi og næringsstoffer»**, levert via Helsedirektoratets
  **Innholdstjeneste-API** (normerende innhold).

## Grunnlag for godkjenning

- **Autoritativ norsk myndighetskilde** for kosthold og ernæring – det normative grunnlaget for
  hvordan helse vurderes i Norge.
- **Lisens: NLOD** (Norsk lisens for offentlige data) – fri bruk, også kommersielt, med
  kildeangivelse. Trygt for en mulig kommersiell app (i motsetning til de ikke-kommersielle kildene
  GBD/PhyFoodComp).
- **Maskinlesbart API** (JSON) – egnet for kontrollert, attribuert henting når nett er åpnet.
- Parallell til **NNR 2023** (`scoring_methodology`): begge er normativt/metodisk grunnlag for
  matgruppe-helse, ikke per-ingrediens-tallkilder.

## Krav til bruk (NLOD, fra Helsedirektoratet)

Disse kravene må følges i all bruk (gjengitt fra repo-eiers vilkår):

1. **Oppgi/merk Helsedirektoratet som kilde** tydelig i brukerrettet tekst.
2. **Ikke fremstå som / på vegne av Helsedirektoratet.**
3. **Ikke endre det faglige innholdet.**
4. **Hold deg innenfor loven.**

## Avgrensning av godkjenningen

Gjelder **bare `scoring_methodology`**. **Ikke** godkjent for:

- næring (`nutrition`) – Matvaretabellen (+ Fineli) er tallkilden for næringsinnhold;
- miljø (`environment`), pris (`price`), dyrevelferd (`animal_welfare`), oppskrifter (`recipe`).

Kilden er et **normativt/metodisk grunnlag** (hvordan vi vekter/vurderer), ikke per-ingrediens-tall.

## Teknisk egnethet

- **API:** Helsedirektoratets Innholdstjeneste-API (OpenAPI 1.0, JSON). Servere oppgitt i
  spesifikasjonen er QA (`https://api-qa.helsedirektoratet.no/innhold`); produksjon forventes på
  `https://api.helsedirektoratet.no/innhold` og må bekreftes ved første henting.
- **Innhold:** normerende innhold (nasjonale faglige retningslinjer/råd, veiledere, rapporter) med
  stabile id-er og lenker – egnet for sporbar, attribuert henting.
- **Henting:** når nett er åpnet gjøres en **kontrollert** henting (identifiserende User-Agent, kun
  strukturerte fakta, snapshot + `retrievedAt`/`snapshotHash`), aldri systematisk tømming.

## ⚠️ Forutsetning for live henting: egress-allowlist (infra, ikke kode)

Godkjenning (governance) og **nett-tilgang** (miljøkonfig) er to forskjellige ting. Per nå er
`api.helsedirektoratet.no` **ikke** i kjøremiljøets egress-allowlist, så et forsøk på henting svarer
`403 Host not in allowlist`. **Repo-eier må legge til vertene** før data kan hentes:

- `api.helsedirektoratet.no` (produksjon)
- `api-qa.helsedirektoratet.no` (QA/test, valgfritt)

Dette gjøres i miljøoppsettet for Claude Code på web (ikke i repoet) – se
<https://code.claude.com/docs/en/claude-code-on-the-web>. Inntil da er kilden **registrert og
godkjent**, men ingen verdier er hentet eller publisert.

## Besluttet `allowedUse`

- **`full`** for `scoring_methodology` (NLOD tillater det, med kildeangivelse). Andre dimensjoner:
  ikke godkjent.

## Caveats

- Ikke rå ingrediensdata; brukes ikke som direkte næringskilde.
- Normativt/metodisk grunnlag for helseskår, ikke per-ingrediens-tall.
- NLOD-attribusjon (oppgi Helsedirektoratet) kreves i brukerrettet tekst.
- Faglig innhold skal gjengis uendret; vi skal ikke fremstå som/på vegne av Helsedirektoratet.
- Live henting forutsetter egress-allowlisting (se over); ingen henting har skjedd ennå.

## Kort konklusjon

- **Status:** `approved + full` for `scoring_methodology` (besluttet 2026-06-14).
- **Bruk:** normativt/metodisk grunnlag for helseskår, med kildeangivelse til Helsedirektoratet.
- **Neste steg (krever repo-eier):** legg `api.helsedirektoratet.no` i egress-allowlist → kontrollert
  henting av kostråd/referanseverdier → koble inn i helseskårings-metodikken.
