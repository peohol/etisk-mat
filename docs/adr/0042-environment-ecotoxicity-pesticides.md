# ADR 0042: Tenn «pesticid- og økotoksisk belastning»-delskåren (AGRIBALYSE-økotoksisitet)

- Status: Akseptert
- Dato: 2026-06-11
- Relatert: ADR 0033 (`environment@1.0.0`), ADR 0039/0040, `docs/scoring/environment-1.0.0.md`

## Kontekst

`environment@1.0.0` har en delskår «pesticid- og økotoksisk belastning» (vekt 10) som var stubbet.
Mattilsynets restovervåking ble vurdert, men måler **rester i maten** (mattrygghet), ikke **økotoksisk
belastning på miljøet** – feil datatype for denne delskåren. AGRIBALYSE (godkjent kilde, Etalab Open)
har derimot en ekte **ferskvanns-økotoksisitet** per kg (EF 3.1, CTUe/kg).

## Beslutning

1. **Ny bevis-enhet `ctue_ecotox`** (CTUe per kg) i `EvidenceValueUnit` (domene + DB-CHECK-migrasjon
   `20260610170000` + `verify.sql`).
2. **Delskåren tennes** fra `ctue_ecotox` med logaritmisk avbildning (samme familie som klima/areal):
   `100 − 16 · log2(1 + CTUe/10)`. Konservativt scenario per indikator. Samme på oppskriftsnivå
   (massevektet). Avbildningen er **foreløpig/kalibrerbar**.
3. **Ingen versjonsbump** – planlagt aktivering innenfor `environment@1.0.0` (jf. ADR 0033); vekter og
   struktur er uendret.
4. **Import:** verifiserte CTUe/kg fra AGRIBALYSE v3.2 «Synthese» (rå varianter) for demo-/eksempel-
   ingrediensene. Attribusjon: «Source ADEME, données AGRIBALYSE v3.2».

## Hvorfor ikke Mattilsynet til denne delskåren

Restovervåking måler forbrukereksponering (mat), ikke miljøets økotoksiske belastning, og
deteksjonsrate ≠ skade (norske gulrøtter har høy deteksjon men lave nivåer). Mattilsynet-data passer
et fremtidig **mattrygghets-/restsignal**, ikke denne miljø-delskåren.

## Konsekvenser

- Fire av sju miljø-delskårer er nå tent med ekte, kildebelagte tall (klima, areal,
  eutrofiering/forsuring, vann, økotoksisitet → faktisk fem). Gjenstår: biodiversitet/avskoging
  (DeDuCE per-tonn), norsk logistikk.
- AGRIBALYSE er fransk/EU-kontekst; norsk overførbarhet er notert som forbehold per bevis og i
  kildevurderingen.
