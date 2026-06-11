# ADR 0044: Tenn «biodiversitet og avskoging»-delskåren som DeDuCE-risikoflagg

- Status: Akseptert (forslag for review)
- Dato: 2026-06-11
- Relatert: ADR 0033 (`environment@1.0.0`), ADR 0042, `docs/source-policy/reviews/` (DeDuCE)

## Kontekst

«Biodiversitet og avskoging» (vekt 20) var stubbet. DeDuCE (godkjent kilde, `src-deduce-deforestation`)
gir **absolutt** avskogingsattribusjon per vare/land/år – ikke et per-kg-fotavtrykk. Et presist per-kg
biodiversitetstall finnes derfor ikke rent i dataene vi har (AGRIBALYSEs LUC-kolonne er upålitelig i
fransk kontekst; «utilisation du sol» overlapper med areal-delskåren). DeDuCEs RANGERING av hvilke
varer som driver avskoging er derimot robust og dokumentert.

## Beslutning

1. **Ny bevis-enhet `biodiversity_risk`** – en DIREKTE delskårverdi i `[0, 100]` (basis `absolute`,
   høyere = lavere risiko), IKKE et per-kg-mål. Domene + DB-CHECK-migrasjon `20260611130000` +
   `verify.sql`.
2. **Rubrikk `deforestation-risk@0.1.0`** (`mapDeforestationRisk`): avbilder en råvares DeDuCE-
   dokumenterte avskogingsrisiko (`very_high`…`negligible`) til en delskårverdi. Foreløpige,
   kalibrerbare tier-verdier (25/40/55/80/90).
3. **Delskåren tennes** fra `biodiversity_risk` (egen lesesti i `environment@1.0.0`, utenom per-kg-
   scenarioene; konservativt = laveste verdi). Oppskriftsnivå: massevektet over linjene. Confidence
   på bevisene er lav (0.3).
4. **Ingen versjonsbump** – planlagt aktivering innenfor `environment@1.0.0`; vekter/struktur uendret.

## Hvorfor risikoflagg, ikke per-kg

Per-kg avskogingsfotavtrykk krever produksjons-/forbruksmengder (FAOSTAT) som ikke ligger i DeDuCE-
filene, og dashbordets per-tonn-eksport var ikke tilgjengelig. Risikorangeringen er det robuste
signalet vi faktisk har. Animalske produkter med soyafôr får `moderate` (indirekte risiko som DeDuCEs
fysiske modell ikke fanger direkte).

## Konsekvenser

- Seks av sju miljø-delskårer er nå tent (kun «norsk logistikk» gjenstår). Biodiversitet er tydelig
  merket som et kildebelagt risikoflagg med lav confidence, ikke et målt per-kg-tall – kalibrerbart.
- Strategisk: AGRIBALYSE er per-kg-ryggraden for miljø; spesialiserte kilder (P&N, DeDuCE) brukes som
  per-indikator-/referansegrunnlag.
