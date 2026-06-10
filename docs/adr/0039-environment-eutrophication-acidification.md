# ADR 0039: Tenn «eutrofiering og forsuring»-delskåren i environment@1.0.0 (P&N-data)

- Status: Akseptert
- Dato: 2026-06-10
- Relatert: ADR 0033 (`environment@1.0.0`), `docs/scoring/environment-1.0.0.md`,
  `docs/source-policy/reviews/poore-nemecek-2018.md`, ADR 0010 (bevis-enheter)

## Kontekst

`environment@1.0.0` (ADR 0033) har sju delskårer; «eutrofiering og forsuring» (vekt 10) var stubbet
som «ikke tilgjengelig» i påvente av egne bevistyper. ADR 0033 fastslo eksplisitt at de stubbede
delskårene «lyser opp når egne bevistyper innføres – uten å endre vektene». Poore & Nemecek-datasettet
(godkjent kilde, `src-poore-nemecek-2018`) inneholder både **forsuring (g SO2-ekv/kg)** og
**eutrofiering (g PO4-ekv/kg)** per matvare.

## Beslutning

1. **Nye bevis-enheter:** `g_so2e` (forsuring) og `g_po4e` (eutrofiering), per kg – lagt til
   `EvidenceValueUnit` (domene + DB-CHECK-migrasjon `20260610150000` + `verify.sql`).
2. **Delskåren tennes** fra disse: hver av forsuring/eutrofiering avbildes til `[0, 100]` med en
   logaritmisk kurve (samme familie som klima/areal), og delskåren er **snittet** av de tilgjengelige
   (minst én må finnes). Konservativt (verste) scenario per indikator, som de øvrige delskårene.
   Samme behandling på oppskriftsnivå (massevektet intensitet per indikator, så snitt).
3. **Ingen versjonsbump.** Dette er den planlagte aktiveringen innenfor `environment@1.0.0`
   (jf. ADR 0033); vekter og struktur er uendret. Den interne avbildningen er – som de øvrige – merket
   **foreløpig og kalibrerbar**.
4. **Import:** verifiserte P&N-Mean-verdier (datasett S2, «Results - Retail Weight») for forsuring og
   eutrofiering importert for demo-/eksempelingrediensene, slik at miljøboksen lyser opp i appen.

## Foreløpig avbildning (kalibrerbar)

```
forsuring:    100 − 15 · log2(1 + gSO2e/10)     → [0, 100]
eutrofiering: 100 − 15 · log2(1 + gPO4e/10)     → [0, 100]
delskår = snitt av de tilgjengelige
```

Skala/koeffisient er valgt slik at plantevarer skårer høyt og animalske lavt (jf. datafordelingen),
men kan justeres uten å endre den vedtatte strukturen.

## Konsekvenser

- «Eutrofiering og forsuring» vises nå med ekte, kildebelagte tall der bevis finnes (ikke lenger
  «Holdt utenfor»). De tre øvrige stubbene (biodiversitet, pesticider, logistikk) gjenstår.
- Confidence reflekterer som før dekning × bevis-confidence × scenariosamsvar.
- Avbildningskurven er repo-eiers å kalibrere; endring bumper ikke versjonen før strukturen endres.

## Alternativer vurdert

- **Egen versjon (environment@1.1.0):** avvist – ADR 0033 definerte aktiveringen som del av 1.0.0;
  vekter/struktur er uendret.
- **Separate delskårer for forsuring og eutrofiering:** avvist – den vedtatte strukturen har dem som
  én delskår (vekt 10); vi avbilder begge og snitter.
