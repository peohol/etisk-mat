# ADR 0038: Velferdsrubrikk `welfare-rubric@0.1.0` (rådata → `wq_*` for oppdrettsfisk)

- Status: Akseptert
- Dato: 2026-06-10
- Relatert: `docs/scoring/proposals/07-velferdsrubrikk.md` (godkjent forslag),
  `docs/scoring/welfare-rubric-0.1.0.md` (spesifikasjon), ADR 0034 (`welfare@1.0.0`),
  `docs/source-policy/reviews/veterinaerinstituttet-fiskehelse.md`, `packages/scoring`

## Kontekst

`welfare@1.0.0` (ADR 0034) konsumerer ferdige `wq_*`-delvurderinger i `[0, 100]`, men kildene (f.eks.
Veterinærinstituttets Fiskehelserapport) oppgir RÅDATA som sjøfasedødelighet i prosent. Steget fra
«14,2 % dødelighet» til «`wq_health` ≈ 28» er et faglig terskelvalg. Inntil nå ble dette gjort med en
hardkodet, provisorisk avbildning i importlaget (`apps/web/src/data/sourced-impact.ts`). Repo-eier har
godkjent forslag 07 (med foreslått kurve).

## Beslutning

Innfør `welfare-rubric@0.1.0` (`mapFishWelfareRubric` i `@etisk-mat/scoring`) som en ren, versjonert,
testet avbildning fra rådata → `wq_*` for **oppdrettsfisk**:

1. **`wq_health`** fra sjøfasedødelighet via vedtatt stykkevis-lineær kurve: ≤5 %→70, 10 %→45,
   15 %→25, ≥20 %→10 (clamp utenfor endepunktene).
2. **`wq_slaughter`** = 55, −10 ved dokumentert stressende avlusing (default føre-var: ja).
3. **`wq_environment` (35), `wq_behaviour` (40), `wq_feeding` (55)** er foreløpige sjablonger for
   sjømerd-hold, raffineres når egne bevistyper (lus, vannkvalitet) innføres.
4. **Konservativ (streng fiskemodell):** ved usikkerhet trekkes delskåren ned, ikke opp.
5. **Importlaget kaller rubrikken** i stedet for å hardkode `wq_*`; de produserte
   `wq_*`-`EvidenceItem`-ene refererer rubrikkversjonen og det kildebelagte rådatumet.

## Konsekvenser

- Avbildningen er nå eksplisitt, forklarbar og versjonert; endringer bumper versjonen og dokumenteres.
- For laks 2025 (14,2 %) gir rubrikken `wq_health` 28,2 (mot tidligere skjønnsmessige 25) – nå fra en
  begrunnet kurve. Confidence på de avledede bevisene holdes moderat (0,4) fordi rubrikken er tidlig.
- Sjablongene (`wq_environment`/`wq_behaviour`/`wq_feeding`) er den åpne delen; de strammes når
  rådata-bevistyper for lus/vannkvalitet finnes (egen, godkjenningspliktig utvidelse).

## Alternativer vurdert

- **Beholde hardkodet avbildning i importlaget:** avvist – ikke versjonert, ikke gjenbrukbar, skjuler
  et faglig valg i data.
- **Lagre rå dødelighet som egen `EvidenceItem`-enhet (`pct_mortality`) nå:** utsatt – rubrikken tar
  tallet direkte, og rådatumet er sitert i `claim`/`notes`; egen bevistype innføres med de øvrige
  rådata-enhetene (lus m.m.) i en senere versjon.
