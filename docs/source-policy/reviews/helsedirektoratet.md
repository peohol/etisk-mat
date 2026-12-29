# Kildevurdering og beslutning: Helsedirektoratet – kostråd, næringsstoffer og referanseverdier

> **Beslutningsprotokoll.** Helsedirektoratets API er **menneskelig godkjent** av repo-eier som kilde
> for `scoring_methodology` (`approved + full`). Dette dokumentet er både beslutningsgrunnlaget og
> protokollen. Kilden gir **normativt/metodisk grunnlag** for helseskår – ikke rå ingrediensdata (det
> er Matvaretabellens rolle). **Ingen data er hentet ennå:** API-et krever en abonnementsnøkkel (se
> under). En nøkkel-gated klient er klar (ADR 0077). Se `docs/source-policy/source-approval-policy.md`.

## Beslutning (protokoll)

- **Dato:** 2026-06-14
- **Beslutningstaker:** repo-eier (menneskelig review). «Jeg tillater Helsedirektoratets API … Vi kan
  bruke det fritt til helsevurderingene så lenge vi følger kravene.»
- **Status:** `approved` + `allowedUse: full` for `allowedForDimensions: ["scoring_methodology"]`.
- **Kilde-id:** `src-helsedir-kostrad`.
- **Hva vi bruker:** Nasjonale faglige råd **«Kostråd og næringsstoffer»** og rapporten
  **«Referanseverdier for energi og næringsstoffer»**, levert via Helsedirektoratets
  **Innholdstjeneste-API** (normerende innhold).

- **Tillegg 2026-12-29:** repo-eier valgte også porsjonen «tilsvarende 100 gram … en liten bolle med salat» fra «Det
  bør tilbys grønnsaker og frukt/bær daglig» (`0006-0002-cdb03e67-e363-46d3-8952-a2511945133b`) for salat som
  tilbehør uten mengde ([#957](https://github.com/peohol/etisk-mat/issues/957)). Sitatet er lest av Kunnskap. Notatet på
  linjen oppgir kilden. Andre porsjoner herfra krever et nytt valg.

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

## ⚠️ Forutsetning for live henting: abonnementsnøkkel (krever repo-eier)

`api.helsedirektoratet.no` er nå i egress-allowlisten, men Innholdstjeneste-API-et ligger bak Azure
API Management og svarer `401 «missing subscription key»` uten en **abonnementsnøkkel**. Nøkkelen er en
hemmelighet og legges ALDRI i repoet. **Repo-eier må (engangsoppsett):**

1. Registrere en bruker på <https://utvikler.helsedirektoratet.no>.
2. Abonnere på «Innholdstjenesten» og kopiere abonnementsnøkkelen.
3. Sette `HELSEDIR_SUBSCRIPTION_KEY=<nøkkel>` i `.env` lokalt og som GitHub-secret i miljøet.

En nøkkel-gated klient (`@etisk-mat/public-data`, ADR 0077) er klar og feiler trygt/forklarende uten
nøkkel – den fabrikkerer aldri data. Se runbook `docs/runbooks/offentlig-data-innhenting.md`.

## Besluttet `allowedUse`

- **`full`** for `scoring_methodology` (NLOD tillater det, med kildeangivelse). Andre dimensjoner:
  ikke godkjent.

## Caveats

- Ikke rå ingrediensdata; brukes ikke som direkte næringskilde.
- Normativt/metodisk grunnlag for helseskår, ikke per-ingrediens-tall.
- NLOD-attribusjon (oppgi Helsedirektoratet) kreves i brukerrettet tekst.
- Faglig innhold skal gjengis uendret; vi skal ikke fremstå som/på vegne av Helsedirektoratet.
- Live henting forutsetter en abonnementsnøkkel (se over); ingen henting har skjedd ennå.

## Kort konklusjon

- **Status:** `approved + full` for `scoring_methodology` (besluttet 2026-06-14). Klient klar (ADR 0077).
- **Bruk:** normativt/metodisk grunnlag for helseskår, med kildeangivelse til Helsedirektoratet.
- **Neste steg (krever repo-eier):** skaff en abonnementsnøkkel (`HELSEDIR_SUBSCRIPTION_KEY`) →
  kontrollert henting av kostråd/referanseverdier → mapp til helseskårings-metodikken.
