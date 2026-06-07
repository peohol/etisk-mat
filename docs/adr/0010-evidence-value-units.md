# ADR 0010: Kontrollert enhetsvokabular for EvidenceItem

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

`EvidenceItem.valueUnit` var ren fritekst. Det gir ingen struktur, gjør aggregering
upålitelig og åpner for inkonsistente enheter («kg CO2e», «kgCO2e», «kg co2» …) før
vi i det hele tatt har hentet inn data.

## Beslutning

- Innfør `EvidenceValueUnit` som et **kontrollert vokabular** (enum) for enheter vi
  forventer tidlig: `g`, `mg`, `µg`, `kcal`, `kJ`, `g_protein`, `g_fat`,
  `g_carbohydrate`, `g_fiber`, `g_salt`, `kg_co2e`, `l_water`, `m2_land`, `nok`,
  `unknown`.
- `valueUnit` bruker dette vokabularet. `valueUnitText` beholdes som **valgfritt
  tillegg** for spesialtilfeller som ennå ikke dekkes.
- Validering: når `value` er satt, kreves både `valueUnit` og `valueBasis`. Rent
  beskrivende bevis (uten `value`) trenger ingen av delene.

Vokabularet er bevisst ufullstendig. Målet er å fjerne ren fritekst som eneste
struktur, ikke å gjøre enhetene perfekte nå.

## Konsekvenser

- Strukturerte enheter gjør senere aggregering og normalisering mulig.
- `unknown` finnes for tilfeller der enheten ikke er fastsatt.
- Vokabularet vil vokse; utvidelser bør dokumenteres (kort) her eller i en ny ADR.

## Alternativer vurdert

- **Beholde fritekst:** forkastet – ingen struktur, inkonsistensrisiko.
- **Fullt enhetssystem nå (dimensjoner, SI-prefikser, omregning):** forkastet –
  overmodellering før vi har reelle data.
