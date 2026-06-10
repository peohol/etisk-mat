# Velferdsrubrikk `welfare-rubric@0.1.0` (oppdrettsfisk)

> **Status:** GODKJENT og implementert i `@etisk-mat/scoring` (`mapFishWelfareRubric`). Se forslaget i
> `proposals/07-velferdsrubrikk.md` og ADR 0038. Avbilder kildebelagte rådata → `wq_*`-delskårer som
> `welfare@1.0.0` konsumerer. Konservativ (godkjent streng fiskemodell).

## Hva den gjør

Tar rådata om oppdrettsfisk og produserer de fem Welfare Quality-delskårene i `[0, 100]`:

```
mapFishWelfareRubric({ seaPhaseMortalityPct, stressfulDelousing? })
  → { formulaVersion: "welfare-rubric@0.1.0", subscores: [{ unit, value, rationale }, …] }
```

## Avbildning (vedtatt)

| Delskår | Drives av | Avbildning |
| --- | --- | --- |
| `wq_health` | Sjøfasedødelighet (%) | Stykkevis-lineær kurve: ≤5 %→70, 10 %→45, 15 %→25, ≥20 %→10 |
| `wq_slaughter` | Stressende avlusing/slakt | 55, −10 ved dokumentert stressende avlusing (default føre-var: ja) |
| `wq_environment` | Lus/vannkvalitet/tetthet i merd | Sjablong 35 (raffineres med egne bevistyper) |
| `wq_behaviour` | Naturlig atferd i merd | Sjablong 40 |
| `wq_feeding` | Fôring | Sjablong 55 |

`wq_health`-kurven clamper utenfor endepunktene (≤5 % → 70, ≥20 % → 10) og interpolerer lineært
mellom knekkpunktene. For laks 2025 (14,2 % dødelighet) gir den `wq_health` = 28,2.

## Prinsipper (arvet fra ADR 0034)

- **Konservativ:** ved usikkerhet trekkes delskåren ned.
- **Forklarbar:** hver `wq_*`-verdi bærer en `rationale` og kan spores til rådata + rubrikkversjon.
- **Versjonert:** endring i kurve/sjablong bumper versjonen.

## Bruk i importlaget

`apps/web/src/data/sourced-impact.ts` kaller rubrikken med Fiskehelserapportens sjøfasedødelighet
(14,2 %, 2025) i stedet for å hardkode `wq_*`. De produserte `wq_*`-`EvidenceItem`-ene har dimensjon
`welfare`, basis `absolute`, kilde = Fiskehelserapporten (`src-veterinaerinstituttet-fiskehelse`), og
`notes` som oppgir rubrikkversjonen. Confidence holdes moderat (0,4) – rubrikken er en tidlig versjon.

## Gjenstår (mot 1.0.0)

- Egne bevistyper for rådataene (lus per fisk, vannkvalitet) som strammer sjablongene
  `wq_environment`/`wq_behaviour`.
- Eksplisitt `wq_health`-bidrag fra sår/deformiteter i tillegg til dødelighet.
- Egne rubrikker for landdyr og villfanget fisk.
- Eventuell egen `EvidenceItem`-enhet for rå dødelighet (`pct_mortality`) for full provenance på
  inndatatallet.
