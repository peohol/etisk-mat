# ADR 0081: `density`-dimensjon for kilder + godkjenning av FAO/INFOODS Density Database

- Status: Akseptert
- Dato: 2026-06-15
- Relatert: ADR 0006 (enheter/`stk`, kanonisk masse), ADR 0008/0055 (kilderegisteret), ADR 0051
  (kildepolicy), ADR 0074/0077 (faktatall-mønsteret med manuell transkripsjon + attribusjon).
  Masselaget (`resolveIngredientMassGrams` i `@etisk-mat/scoring`) som bruker `densityGramPerMl`.

## Kontekst

Plattformen regner oppskriftsmengder om til kanonisk masse (gram) for masse-vektet aggregering.
`ml`→`g` krever en tetthet per ingrediens (`Ingredient.densityGramPerMl`). Vi hadde **ingen
godkjent kilde** for vekt-volum-omregning, så tetthetsverdier kunne ikke belegges – og dermed ikke
inngå i publisert output (kildegaten krever en `approved + full` kilde).

To hindringer:

1. **Ingen passende kildedimensjon.** `SourceDimension` dekket recipe/nutrition/price/environment/
   animal_welfare/scoring_methodology. Tetthet er et fysisk mål for enhetsomregning, ikke noen av
   disse. Koden anerkjente alt at «det finnes ingen ren `SourceDimension` for fysiske mål»
   (`isSourceRecordPublishable` i `evidenceSourceApproval.ts`), og admin-laget refererte uformelt til
   «density/conversion».
2. **Ingen registrert kilde.** Repo-eier la inn FAO/INFOODS Density Database v2.0 (2012) som
   referansedokument og godkjente den som kilde for formålet.

## Beslutning

### 1. Ny `density`-dimensjon i `SourceDimension`

Legger til `"density"` i `SourceDimension`-enumet (`packages/domain/src/source.ts`) for fysiske mål
til vekt-volum-omregning. Dette gjør tetthetskilder gatebare på lik linje med andre dimensjoner
(`approved`-invarianten krever minst én dimensjon), i stedet for å lene seg på den udimensjonerte
`isSourceRecordPublishable`-stien.

- Ingen DB-migrasjon: `source_records.allowed_for_dimensions` er `text[]` uten verdi-`check`.
- Norsk etikett lagt til i `SOURCE_DIMENSION_LABELS_NB` («tetthet/omregning»).
- Kildesøk-promptens dimensjonsliste oppdatert.

### 2. FAO/INFOODS Density Database godkjent som `density`-kilde (faktatall)

`src-fao-infoods-density`: `approved` + `allowedUse: full` for `allowedForDimensions: ["density"]`.

- **Lisens (verifisert fra dokumentet):** «© FAO 2012. All rights reserved. … Non-commercial uses
  will be authorized free of charge … Reproduction for resale or other commercial purposes … may
  incur fees.» Dette er **ikke** en åpen/CC-lisens.
- **Grunnlag:** numeriske tetthetsverdier (g/ml) er fysiske faktaopplysninger og ikke
  opphavsrettsbeskyttet – samme faktatall-prinsipp som for Poore & Nemecek (ADR-mønster). Kun
  enkeltverdier vi trenger transkriberes **manuelt** med presis sitering; ingen prosa/figurer
  reproduseres utover normal sitering, ingen API/crawling.
- **Attribusjon:** FAO/INFOODS oppgis i brukerrettet tekst der avledede masser/skårer vises.
- Beslutningsprotokoll: `docs/source-policy/reviews/fao-infoods-density.md`.

## Konsekvenser

- Tetthetsverdier kan nå belegges (`AttributeProvenance`/`EvidenceItem` med
  `sourceRecordId = src-fao-infoods-density`) og passere kildegaten for `density`, slik at
  `ml`→`g`-masser kan inngå i publisert, sporbar output.
- Godkjenningen er avgrenset til `density` og til enkeltverdier som fakta – **ikke** en reproduksjon
  av hele tabellverket. Den ikke-kommersielle lisensen må re-vurderes før en eventuell bred
  kommersiell reproduksjon (jf. at den beslektede `src-phyfoodcomp` er `restricted`).
- Selve datainnhentingen (hvilke ingredienser som får hvilken tetthet) er ikke gjort her; dette
  åpner kun rettighets-/registergrunnlaget.
