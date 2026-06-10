# ADR 0040: Knapphetsvektet vann i environment@1.0.0 (P&N stress-weighted water)

- Status: Akseptert
- Dato: 2026-06-10
- Relatert: ADR 0033 (`environment@1.0.0`), ADR 0039, `docs/scoring/environment-1.0.0.md`,
  `docs/source-policy/reviews/poore-nemecek-2018.md`

## Kontekst

Vann-delskåren (vekt 10) brukte rått vannvolum (`l_water`) som en uttrykt **proxy**, med forbehold om
at knapphetsvekting manglet. Poore & Nemecek-datasettet har en egen kolonne for **stress-weighted
water use** (knapphetsvektet vannbruk) per matvare.

## Beslutning

1. **Ny bevis-enhet `l_water_scarcity`** (L-ekv per kg) i `EvidenceValueUnit` (domene + DB-CHECK-
   migrasjon `20260610160000` + `verify.sql`).
2. **Vann-delskåren foretrekker** `l_water_scarcity` når det finnes (knapphetsvektet avbildning), og
   faller ellers tilbake på `l_water` som svakere proxy. Proxy-forbeholdet vises **bare** når råvolum
   faktisk ble brukt. Samme på oppskriftsnivå.
3. **Ingen versjonsbump** – planlagt forbedring innenfor `environment@1.0.0` (jf. ADR 0033); vekter
   og struktur uendret. Avbildningen er foreløpig/kalibrerbar:
   `100 − 16 · log2(1 + L-ekv/1000)`.
4. **Import:** verifiserte P&N-Mean-verdier (Stress-Weighted Water Use) for demo-/eksempelingrediensene.

## Konsekvenser

- Vann-delskåren reflekterer nå lokal vannknapphet der data finnes, ikke bare rått volum, og
  proxy-forbeholdet forsvinner for disse.
- `l_water`-proxyen beholdes som fallback for ingredienser uten knapphetsvektede tall.
