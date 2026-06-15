# Kildevurdering og beslutning: FAO/INFOODS Density Database – tetthet/omregning (`density`)

> **Beslutningsprotokoll.** FAO/INFOODS Density Database v2.0 (2012) er **menneskelig godkjent** som
> kilde for `density` (`approved + full`). Dette dokumentet er både beslutningsgrunnlaget og
> protokollen. Ingen scraping og ingen live API-avhengighet i runtime; numeriske tetthetsverdier
> transkriberes **manuelt** med eksplisitt kildehenvisning til FAO. Se
> `docs/source-policy/source-approval-policy.md` for flyten og ADR 0082 for `density`-dimensjonen.

## Beslutning (protokoll)

- **Dato:** 2026-06-15
- **Beslutningstaker:** repo-eier (menneskelig review).
- **Status:** `approved` + `allowedUse: full` for `allowedForDimensions: ["density"]`.
- **Kilde-id:** `src-fao-infoods-density`.
- **Referanse:** FAO/INFOODS, *Density Database Version 2.0*, Rome, 2012. E-ISBN 978-92-5-107346-9
  (PDF). Sammenstilt av U.R. Charrondiere m.fl.

## Bakgrunn / behov

Vi manglet en belagt kilde for **vekt-volum-omregning**. Plattformen regner oppskriftsmengder om til
kanonisk masse (gram) for masse-vektet aggregering; `ml`→`g` krever en tetthet (`densityGramPerMl`,
ADR 0006 + masselaget i `@etisk-mat/scoring`). Uten kildebelagt tetthet kunne ikke disse massene
inngå i publisert output. FAO/INFOODS Density Database er en autoritativ, etablert sammenstilling av
tetthet/spesifikk vekt for matvarer og væsker, og dekker dette behovet.

## Grunnlag for godkjenning

- **Autoritativ FAO/INFOODS-referanse** for tetthet/spesifikk vekt (repo-eiers vurdering).
- **Faktaopplysninger (numeriske tetthetsverdier, g/ml) er ikke opphavsrettsbeskyttet** – tall kan
  gjengis så lenge kilden oppgis. Dette er samme faktatall-prinsipp som for Poore & Nemecek (2018):
  vi reproduserer ikke rapportens tekst/figurer utover normal sitering, kun de enkelte
  tetthetsverdiene vi faktisk bruker.

## Lisens (verifisert fra dokumentet)

> «© FAO 2012. All rights reserved. FAO encourages reproduction and dissemination of material in this
> information product. Non-commercial uses will be authorized free of charge, upon request.
> Reproduction for resale or other commercial purposes, including educational purposes, may incur
> fees.» (E-ISBN 978-92-5-107346-9, copyright@fao.org)

Dette er **ikke** en åpen/Creative Commons-lisens. Den ikke-kommersielle profilen ligner den andre
FAO/INFOODS-kilden i registeret (`src-phyfoodcomp`, som er `restricted`). Forskjellen her er at
godkjenningen **kun** hviler på faktatall-prinsippet: vi legger inn enkeltverdier (tetthet) som
fysiske fakta med kildehenvisning, ikke en reproduksjon av selve tabellverket.

## Avgrensning av godkjenningen

Gjelder **bare `density`** (vekt-volum-omregning). Ikke godkjent for nutrition, environment,
animal_welfare, price, recipe eller som scoring_methodology.

## Attribution-krav

- Brukerrettet tekst som viser masser/skårer avledet via en tetthet herfra skal **oppgi FAO/INFOODS
  (Density Database 2.0, 2012)** som kilde.
- Importerte `AttributeProvenance`/`EvidenceItem`/`SourceMetadata` for `densityGramPerMl` skal kunne
  spores til kilden via `sourceRecordId = src-fao-infoods-density` (gjerne med tabell/rad/side i
  `claim`/`notes`).

## Caveats / ved senere bruk

- **Tetthet varierer** med temperatur, bearbeiding og form (hel/oppmalt/kokt/væske) – velg riktig
  oppføring og noter antakelsen i provenance.
- Verdier legges inn **manuelt** med presis sitering (tabell, rad, side, versjon) – ingen API/crawling.
- **Ikke-kommersiell lisens:** re-vurder rettighetene før en eventuell bred kommersiell reproduksjon av
  store deler av tabellen. Godkjenningen dekker enkeltverdier som fakta, ikke tabellverket som helhet.
