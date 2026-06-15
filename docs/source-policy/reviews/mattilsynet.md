# Kildevurdering og beslutning: Mattilsynet – åpne data og dyrevelferd

> **Beslutningsprotokoll.** Mattilsynets **åpne (gratis) data/API-er** og **regelverk/tilsyn/
> veiledning om dyrevelferd** er **menneskelig godkjent** av repo-eier som kilde for `animal_welfare`
> (`approved + full`). De to tidligere oppføringene («Mattilsynet – åpne data/API-er» og «Mattilsynet
> – Dyrevelferd») er **slått sammen** til én kilde, `src-mattilsynet-opendata`.
> Se `docs/source-policy/source-approval-policy.md` for flyten.

## Beslutning (protokoll)

- **Dato:** 2026-06-15
- **Beslutningstaker:** repo-eier (menneskelig review). «Mattilsynet – åpne data/API-er (inkluderer
  Mattilsynet – Dyrevelferd; disse kan slås sammen).»
- **Status:** `approved` + `allowedUse: full` for `allowedForDimensions: ["animal_welfare"]`.
- **Kilde-id:** `src-mattilsynet-opendata` (tidligere `src-mattilsynet-dyrevelferd` er fjernet og
  innlemmet her).
- **Hva vi bruker:** Mattilsynets åpne tilsyns-/overvåkingsdata + dyrevelferdsregelverk som grunnlag
  for landdyr-velferd, sammen med Animalia.

## Grunnlag for godkjenning

- **Autoritativ norsk myndighetskilde** for tilsyn og dyrevelferd; høy pålitelighet.
- **Lisens: NLOD** (typisk for norske offentlige åpne data) – fri bruk, også kommersielt, med
  kildeangivelse (oppgi Mattilsynet). Den **eksakte lisensen for det konkrete åpne endepunktet**
  bekreftes ved første kontrollerte henting.
- Repo-eier har klarert **de åpne (gratis)** API-ene; **betalte** API-er er ikke omfattet.

## Krav til bruk

- **Oppgi Mattilsynet som kilde** (kildeangivelse) i brukerrettet tekst der data/veiledning brukes.
- **Kun åpne (gratis) endepunkter.** Betalte API-er utsettes (egen vurdering ved behov).
- **Foreløpig kun manuell bruk** (`retrievalMethodsAllowed: ["manual"]`): transkribér åpent publisert
  dyrevelferdsregelverk/-veiledning manuelt med sitering. **API-/open-data-bevis opprettes først etter
  at det konkrete åpne endepunktets lisens er bekreftet** ved en kontrollert prøvehenting – da utvides
  `retrievalMethodsAllowed` med `"api"`. Publiserbarhetsgaten (`assessEvidenceSourceApproval`) sjekker
  bare `approved + full + dimensjon`, ikke retrieval-metode, så denne disiplinen holder ikke-verifiserte
  API-data ute inntil endepunktet er bekreftet.

## Avgrensning av godkjenningen

Gjelder **bare `animal_welfare`**. Ikke godkjent for næring, miljø, pris eller oppskrifter. (Restnivåer
av plantevernmidler er en **egen** kilde, `src-mattilsynet-pesticid`, og er ikke omfattet her.)

## Caveats

- Gir ikke direkte ingrediensskår; aggregerte/offentlige data må oversettes til **artsspesifikke
  velferdskriterier** (`wq_*`) før de mater scoring.
- Live henting gjøres **ikke i v1**: krever egress-allowlist for Mattilsynet-verten + bekreftelse av
  det konkrete endepunktets lisens.
- Kun strukturerte fakta hentes (ingen prosa/figurer utover normal sitering).

## Kort konklusjon

- **Status:** `approved + full` for `animal_welfare` (besluttet 2026-06-15; sammenslåing av to tidligere
  oppføringer).
- **Bruk:** åpne tilsyns-/overvåkingsdata + dyrevelferdsregelverk som grunnlag for landdyr-velferd.
- **Neste steg:** identifiser konkret åpent endepunkt, bekreft endepunktets lisens, åpne egress og
  gjør en kontrollert prøvehenting før reelle tall mates inn.
