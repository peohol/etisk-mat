# ADR 0129: Kajennepepper låner tetthet + næring fra Chilipulver

- Status: Akseptert
- Dato: 2026-06-29
- Relaterte: `data/pipeline/ingredients/ing-kajennepepper.json`,
  `data/pipeline/admin-evidence/`, `packages/domain/src/enteredEvidence.ts`
  (`buildBorrowedNutritionEvidence`, ADR 0115). Bygger på ADR 0126 (skje-tetthet) og 0127/0128.
  CLAUDE.md-prinsipp 9 (deterministiske tall) + 1 (provenance).

## Kontekst

Kajennepepper (`ing-kajennepepper`) er et pipeline-utkast brukt i «Krydret tomatsuppe» (0,125 ts).
Det fantes ikke i Matvaretabellen-korpuset og hadde verken tetthet eller næring, så ts-linjen kunne ikke
veies eksakt og ingrediens-detaljsiden viste ingen næring. Dette blokkerte ikke kcal-skalering (suppa
skalerte allerede via øvre-grense-estimatet), men ga unøyaktige gram og en tom næringstabell.

Matvaretabellen har ikke kajennepepper, men har **Chilipulver** (matvarekode 06.152). Repo-eier
besluttet at de er ernæringsmessig nær identiske, og at kajennepepper skal LÅNE chilipulverets data
(behold «kajennepepper»-navnet i oppskriften).

## Beslutning

1. **Chilipulver hentet inn i korpuset** (`ing-mvt-chilipulver`, kategori `krydder_urter`) via auto-
   innhentingen (ADR 0073). Det gir kildebelagt næring + tetthet 0,6 g/ml (utledet av teskje-porsjonen
   1 ts = 3 g, ADR 0126-skjelogikken). Chilipulver er nå en ordentlig basisvare i seg selv.
2. **Kajennepepper låner chilipulverets data:**
   - **Tetthet:** `ing-kajennepepper.densityGramPerMl = 0,6` (samme som chilipulver), dokumentert i
     utkastets `description`. Gir riktige gram i oppskriftslinjer.
   - **Næring:** `buildBorrowedNutritionEvidence` (ADR 0115) genererer lånte `EvidenceItem` fra
     chilipulverets næringsbevis – samme kilde (Matvaretabellen) bevart, men LAVERE confidence og
     tydelig «lånt»-merking i `notes`. De skrives som admin-bevis (`data/pipeline/admin-evidence/`) og
     union-es inn i web-skåringen/næringstabellen (samme mekanisme som `enter_data`/`borrow_data`).

## Hvorfor dette er kildebelagt (prinsipp 9)

Alle tall stammer fra Matvaretabellens chilipulver-rad (06.152) – ikke fra en LLM. De lånte
næringsbevisene bærer chilipulverets kilde og er merket som analoge/lånte med redusert confidence, så
usikkerheten ved analogien er eksplisitt. Tettheten er chilipulverets skje-utledede verdi.

## Konsekvenser

- Korpuset vokser med én rad (06.152). Kajennepepper-detaljsiden viser nå (lånt) næring, og
  oppskriftslinjer med kajennepepper veies eksakt.
- Bonus: «Krydret tomatsuppe» går fra et kcal-ANSLAG til fullt kildebelagt energigrunnlag, fordi
  kajennepepper-linjen nå har både masse og næring.
- Dermed er Fase 8-datafiksen for kcal-skalering komplett: alle publiserte oppskrifter med tilstrekkelig
  energidata skalerer, og de tidligere datahullene (krydder-tetthet, jalapeño/limesaft, vann/miso,
  kajennepepper) er lukket med kildebelagte tall.
