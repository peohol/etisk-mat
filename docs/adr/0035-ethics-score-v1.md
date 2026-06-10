# ADR 0035: Etikkskår `ethics@1.0.0` (geometrisk middel med cap/veto, justerte eksponenter)

- Status: Akseptert
- Dato: 2026-06-10
- Relatert: `docs/scoring/proposals/04-etikk.md` (godkjent med endring),
  `docs/scoring/ethics-1.0.0.md` (spesifikasjon), ADR 0032/0033/0034 (delskårene), CLAUDE.md
  (aggregering skal ikke være naivt gjennomsnitt)

## Kontekst

Repo-eier har godkjent etikkmetodikken **med én endring av forslaget**: eksponentene justeres slik
at dyrevelferd vektes opp og helse ned. Vedtatt formel:

```
Etikk = 100 × (Helse/100)^0.30 × (Miljø/100)^0.35 × (Dyrevelferd/100)^0.35
```

(Forslaget hadde 0.35/0.35/0.30.) For planteingredienser uten velferdskomponent gjelder forslagets
`100 × (Helse/100)^0.50 × (Miljø/100)^0.50`. Cap-/veto-reglene ble godkjent som foreslått.

## Beslutning

1. **`ethicsScoreV1` er ren sammenstilling:** input er ferdige delskårer (`health@1.0.0`,
   `environment@1.0.0`, `WelfareScoreV1Result`); ingen nye kilder, ingen egne målinger, tom
   `evidenceIds`. Kontraktsbrudd (feil dimensjon/subjekt) kaster.
2. **Geometrisk middel med vedtatte eksponenter** – straffer lave delskårer hardere enn aritmetisk
   snitt, i tråd med prinsippet om at aggregering ikke skal være naive gjennomsnitt.
3. **Cap-regler:** Dyrevelferd < 20 → tak 25; Miljø < 15 → tak 30. Alltid dokumentert i `caveats`.
4. **Etisk veto-markør:** kritiske velferdsflagg fra `welfare@1.0.0` gir `veto: true` med
   begrunnelser i resultatet (`EthicsScoreV1Result`) og «ETISK VETO» i `caveats` – uavhengig av
   tallverdi. Beregnet på skeptiker-/publiserings-gaten; flere veto-kilder (avskoging, dødelighet)
   kobles på når bevistypene finnes.
5. **Confidence:** geometrisk middel av delskårenes confidence med samme eksponenter – laveste ledd
   veier tungt; confidence 0 i et ledd gir 0 totalt, med tydelig forbehold.
6. **Avgrensning:** pris, tilgjengelighet og hedonisme holdes utenfor (egne dimensjoner).
7. **Ikke-brytende:** placeholderen `ethics@0.1.0-placeholder` står urørt; migrering er eget steg.

## Konsekvenser

- Etikk på ingrediensnivå er nå kjørbar når helse-, miljø- og velferdsskårene foreligger, og kan
  ikke «pyntes» – lav dyrevelferd eller lavt miljø slår gjennom via geometrien, caps og veto.
- Resultattypen `{ score, veto, vetoReasons }` gjør vetoet maskinlesbart for publiserings-gaten uten
  å endre `Score`-kontrakten.
- Endres eksponenter/terskler senere, bumpes versjonen og dokumenteres her og i spesifikasjonen.

## Alternativer vurdert

- **Aritmetisk vektet snitt:** avvist – lar gode tall skjule én svært dårlig dimensjon.
- **Veto som hard nullsetting av skåren:** avvist – verdien skal fortsatt være forklarbar; vetoet er
  en eksplisitt markør for gaten, ikke en taus omskriving av tallet.
- **Forslagets eksponenter (0.35/0.35/0.30):** erstattet av repo-eiers vedtak (0.30/0.35/0.35).
