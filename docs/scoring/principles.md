# Skåringsprinsipper

> **Status:** Skåringsmodulen i v1 er i hovedsak versjonerte **placeholder-funksjoner**. Unntaket
> er `health@0.2.0` – en FORELØPIG HEURISTISK helseskår på ingrediensnivå (ikke validert;
> se `health-0.2.0.md`). Det finnes fortsatt ingen vitenskapelig validert skåring, og skårer på
> eksempeldata er merket `isExampleData`.

## Dimensjoner

Plattformen planlegger skårer for:

- `health` (helse)
- `environment` (miljø)
- `welfare` (dyrevelferd)
- `ethics` (etikk)
- `price` (pris)

Skåringsmodulen implementerer godkjente formler for `health`, `environment`, `welfare` og `ethics`.
Helse og miljø ble i 1.1.0 **re-skopet** (ADR 0096) til de delskårene vi faktisk har kilder til:
`health@1.1.0` (næringstetthet + uheldig belastning) og `environment@1.1.0` (klima, areal,
biodiversitet, vann, eutrofiering/forsuring, pesticider). Helse har i tillegg fått en **utvidet, men
fortsatt rent komposisjonsbasert** nutrient-profiling-modell `health@1.2.0` /
`health-recipe@1.2.0` (ADR 0100): energitetthet, bedre karbohydrat-/fettkvalitet, tilsatt sukker
skilt fra totalt sukker (totalt brukt som svakere proxy med lavere confidence når tilsatt mangler),
protein per energi og en strukturert mikronæringsmodell. Modellen er **heuristisk nutrient profiling,
ikke en validert medisinsk helsevurdering** – tersklene er foreløpige og kalibrerbare, og den vurderer
bevisst **ikke** prosessering/matrise, biotilgjengelighet eller epidemiologiske matgruppeutfall. De tre
databærende delskårene (A 35 / B 35 / C 20) renormaliseres over 90 vektpoeng, med 10 reservert. 1.0.0/
1.1.0 beholdes som egne versjoner; **1.1.0 er den dokumenterte fallbacken** for ingredienser som bare
har grunnleggende makrodata. Se `health-1.2.0.md`. De kildeløse delskårene er tatt ut av den
aktive formelen og vises som ett samlet forbehold, slik at manglende data som gjelder ALLE oppskrifter
likt ikke blåser opp usikkerheten – appens poeng er relativ sammenligning. Verdiene er uendret fra
1.0.0; bare confidence-nevneren og forklaringen endret seg. Se `health-1.1.0.md`/`environment-1.1.0.md`
(1.0.0-docene beholdes som historikk). I tillegg finnes **faktabaserte** (ikke-normaliserte)
per-porsjon-aggregeringer for næring, `environment` (`kg_co2e`/`l_water`/`m2_land`) og `price` (NOK) –
konkrete mengder/kostnad, ikke skårer. (`availability`/tilgjengelighet er fjernet – se ADR 0089.)

## Prinsipper (ikke-forhandlelige)

1. **Versjonerte formler.** Hver formel har en versjon (`formulaVersion`, f.eks.
   `environment@0.1.0-placeholder`). Endres formelen, bumpes versjonen.
2. **Forklarbarhet.** Hver skår har en `ScoreExplanation` med sammendrag, faktorer,
   forbehold og hvilke `EvidenceItem` som ligger til grunn.
3. **Confidence.** Hver skår har et usikkerhetstall i `[0, 1]`.
4. **Beregnet fra grunndata.** Oppskriftsskår beregnes fra underliggende data (mengder i
   kanoniske enheter, nærings-/miljøtall, bevis) – ikke som naivt snitt av ingrediensskårer.
5. **Provenance.** Reelle skårer skal bygge på `EvidenceItem` med kilde. Ingen tall uten belegg.
6. **Tydelig merking.** Eksempel-/placeholderdata merkes med `isExampleData: true`.
7. **Sporbarhet.** Hver `Score` bærer subjekt (`subjectType`/`subjectId`), beregningsgrunnlag
   (`basis`: per_serving/per_100g/total), `formulaVersion` og valgfri `dataVersion`. Sammen med
   `snapshotHash` på kilden gir dette reproduserbarhet.

## Skala

Verdier er normalisert til `[0, 100]` der høyere er bedre langs dimensjonen.
(Eksakt normalisering per dimension defineres når reelle formler innføres.)

## Confidence-rubrikk

Hver vurdering bærer et confidence-tall i `[0, 1]`. Det settes ut fra kildekvalitet
(`SourceMetadata.reliabilityTier`), dekning (hvor mye av grunnlaget som faktisk er belagt)
og samsvar mellom kilder. **Dekning måles mot de databærende delskårene** (ADR 0096), ikke mot en
aspirasjonell full modell: confidence uttrykker hvor sikre vi er *gitt det vi faktisk undersøker*, og
delskårer uten kilde for noen oppskrift trekker derfor ikke ned sikkerheten (de vises som forbehold).

| Intervall | Tolkning |
| --- | --- |
| 0.0–0.2 | Ingen/utilstrekkelig grunnlag (f.eks. placeholder). Skal ikke publiseres. |
| 0.2–0.5 | Svakt – enkeltkilde av lav/ukjent kvalitet, eller dårlig dekning. |
| 0.5–0.8 | Moderat – flere kilder, eller én sterk kilde med god dekning. |
| 0.8–1.0 | Sterkt – flere uavhengige høykvalitetskilder med god dekning og samsvar. |

Placeholder-skårene i v1 ligger bevisst i nederste bånd (0.1).

## Målmetodikk (forslag, ikke vedtatt)

Den planlagte metodikken for reelle skårer (helse, miljø, dyrevelferd, etikk, oppskriftsaggregering)
er beskrevet i [`proposals/`](proposals/README.md). Helse, miljø, dyrevelferd og etikk er godkjent og
implementert (ADR 0032–0035, `<dimensjon>-1.0.0.md`). Nytelse/hedonisme skåres ikke (ADR 0036) –
smak dekkes av fremtidige brukervurderinger.

## Mengde, masse og tetthet

Skåring som vekter etter masse trenger ingrediensmengder i gram. Visningsenheter omregnes til
kanonisk enhet (g/ml) i domenet (ADR 0006), men volum→masse (ml→g) krever tetthet og gjøres
bevisst IKKE som en generell enhetsomregning. `@etisk-mat/scoring` har derfor et lite, forklarbart
masselag (`resolveIngredientMassGrams`, `resolveRecipeIngredientMasses`,
`estimateRecipeTotalMassGrams`):

- kanonisk `g` brukes direkte; kanonisk `ml` ganges med `Ingredient.densityGramPerMl`.
- mangler tetthet (eller ingrediens), returneres et strukturert resultat med `reason`
  (`missing_density` / `missing_ingredient`) i stedet for å kaste – slik at en skår kan forklare
  manglende dekning fremfor å feile stille.

**Provenance:** `densityGramPerMl` er et faktatall og bør ha `AttributeProvenance` (kilde/bevis)
før en tetthetsbasert masse inngår i en PUBLISERT skår. Masselaget håndhever ikke dette; det er en
forutsetning for publisering (se ADR 0007 og 0022).

## Provenance for faktatall (publiseringskrav)

Skåring kan alltid beregnes på tilgjengelige data, men før et resultat **publiseres** som reelt
(`status: published`, `isExampleData: false`) må de inngående faktatallene være sporbare:

- `Ingredient.densityGramPerMl` og `Ingredient.gramPerPiece` er bare skalarer uten egen kilde og
  trenger en `AttributeProvenance`-post (kilde/bevis + confidence) før de inngår i en publisert
  skår/mengde.
- En `stk`-linje kan også løses uten `gramPerPiece` ved at oppskriftslinjen oppgir `canonicalQuantity`
  direkte (ADR 0006). Med `canonicalUnit: "g"` er dette en asserted grammasse som ikke valideres og må
  behandles som et faktatall (dekket av provenance, ellers ikke-publiserbar); med `canonicalUnit: "ml"`
  er det et volum, og publisert masse krever `densityGramPerMl`-provenance. I importerte oppskrifter står
  massen bare der når kildelinjen selv oppgir den; ellers brukes `gramPerPiece`/`gramPerCountedUnit`
  (ADR 20261226-a2bw).
- Næringsverdier fra `EvidenceItem` bærer allerede `source` + `confidence`, men kilden bør være
  **godkjent** (`SourceRecord.approvalStatus = approved`, ADR 0008) før publisering.

Selve skåringsfunksjonene forblir **provenance-agnostiske** – de kaster ikke ved manglende
provenance, på samme måte som masselaget. Et eget publiseringslag skal senere håndheve dekning og
gate publisering: manglende provenance **blokkerer publisering** eller holder resultatet som
`isExampleData` / lav confidence / tydelig caveat, avhengig av kontekst. Plan, attributtliste og
krav til en senere dekningshjelper: ADR 0022 (bygger på ADR 0007).

Det første steget av denne hjelperen finnes som `assessMassProvenanceCoverage` i
`@etisk-mat/scoring` (ren sjekk, ingen håndheving): den vurderer provenance-dekning for
**masse-faktatallene** (`densityGramPerMl`/`gramPerPiece`/eksplisitt `stk`-`canonicalQuantity`) og
utleder et `publishable`-flagg. Et faktatall regnes som dekket bare når **både** verdien finnes og det
finnes en `AttributeProvenance`-post (en post uten verdi gir ikke beregnbar masse); bærer posten selv
en `value`, må den dessuten stemme med entitetsverdien (value-konsistens). Et komplement,
`assessEvidenceSourceApproval`, gater at selve bevisverdiene kommer fra en **godkjent** kilde
(`approvalStatus = approved`, `allowedUse = full`, riktig dimensjon) før publisering.
`assessRecipePublishability` komponerer de to til ett `publishable`-svar for en oppskrift, og krever
også at kildene BAK masse-provenance (via `sourceIds`/`evidenceIds`) er godkjente. Dette er
provenance-/kildegaten; livssyklusporten (`status`/`isExampleData`) er separat og endelig. Se
`packages/scoring/README.md`.

## Veien videre (ikke implementert)

- `health`: `health@0.2.0` (fiber/protein positivt; salt/sukker/mettet fett negativt, per 100 g) er
  på plass som heuristikk. Neste: kalibrering mot kildebelagt næringsdatabase, energitetthet/flere
  variabler, og normalisering per porsjon i aggregeringen.
- `environment`: faktabaserte **per-porsjon-miljømengder** (`estimateRecipeEnvironmentPerServing`:
  `kg_co2e`/`l_water`/`m2_land`, `per_100g`+`per_kg`, massevektet) er på plass som første steg –
  speiler næringsfunksjonen, ikke en normalisert skår. Gjenstår: en normalisert miljøskår med
  kalibrering og livsløpsmetodikk.
- `welfare`: kildebelagte indikatorer, kun for relevante ingredienser.
- `ethics`: tydelig avgrenset mot helse/miljø/velferd, basert på kilder.
- Oppskriftsaggregering: massevektet `health`-aggregering (`health-recipe@0.2.1`) er på plass
  (heuristisk, basis per_100g), nå med forklarende per-porsjon-massekontekst i forklaringen
  (`estimateServingMassGrams`). Faktabaserte **per-porsjon-næringsmengder**
  (`estimateRecipeNutrientsPerServing`) er innført som det første per-porsjon-steget (ADR 0021
  strategi C: konkrete gram per porsjon, ingen normalisert skår). En egen `per_serving`-**helseskår**
  er fortsatt bevisst UTSATT inntil terskler/valideringsgrunnlag finnes (ADR 0021). Øvrige neste
  steg: aggregering for andre dimensjoner og kalibrering mot kildebelagt data.

Hver innføring av en reell formel skal dokumenteres her med versjon og begrunnelse.
