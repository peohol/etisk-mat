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
  at det konkrete åpne endepunktets lisens er bekreftet** ved en kontrollert prøvehenting – og da
  skilles API-/open-data-delen ut som en EGEN kilde (se «Planlagt håndheving» under), ikke bare ved å
  utvide `retrievalMethodsAllowed`. Publiserbarhetsgaten (`assessEvidenceSourceApproval`) sjekker bare
  `approved + full + dimensjon`, ikke retrieval-metode, så denne disiplinen holder ikke-verifiserte
  API-data ute inntil endepunktet er bekreftet.

## Planlagt håndheving når API-et tas i bruk (besluttet 2026-06-16)

I dag (v1) er den manuelle delen (dyrevelferdsregelverk) den eneste autoriserte bruken, og «kun
manuell»-regelen over er en **dokumentert disiplin** – ikke en teknisk sperre, fordi gaten ikke leser
`retrievalMethodsAllowed`. Repo-eier har besluttet at vi beholder dette enkle oppsettet (én sammenslått
kilde) nå, siden ingenting henter data automatisk i v1.

**Når Mattilsynets API faktisk skal tas i bruk**, gjør vi følgende i stedet for bare å legge `"api"`
til på den godkjente kilden:

1. **Skill API-/open-data-delen ut som en egen kilde** (f.eks. `src-mattilsynet-opendata-api`) som
   starter som `candidate` (ikke `approved`). Da **hard-blokkerer** publiserbarhetsgaten alle
   API-bevis automatisk, mens den manuelle dyrevelferdskilden (`src-mattilsynet-opendata`) fortsatt er
   `approved + full`.
2. Bekreft lisensen til det konkrete åpne endepunktet (typisk NLOD/CC BY) ved en kontrollert
   prøvehenting.
3. Først når lisensen er bekreftet, settes API-kilden til `approved + full` med en egen
   review-/beslutningsprotokoll.

Slik flyttes sikkerheten fra «huskeregel» til noe koden selv håndhever, akkurat på det tidspunktet det
begynner å bety noe.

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
- **Neste steg:** identifiser konkret åpent endepunkt, og når API-et tas i bruk: skill det ut som egen
  `candidate`-kilde (hard gate-håndheving), bekreft endepunktets lisens, åpne egress og gjør en
  kontrollert prøvehenting før reelle tall mates inn (se «Planlagt håndheving»).
