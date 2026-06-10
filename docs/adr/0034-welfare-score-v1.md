# ADR 0034: Dyrevelferdsskår `welfare@1.0.0` (Welfare Quality, streng fiskemodell)

- Status: Akseptert
- Dato: 2026-06-10
- Relatert: `docs/scoring/proposals/03-dyrevelferd.md` (godkjent forslag),
  `docs/scoring/welfare-1.0.0.md` (spesifikasjon), ADR 0032/0033 (samme mønster), ADR 0010
  (bevis-enheter), ADR 0035 (etikk-veto)

## Kontekst

Repo-eier har godkjent dyrevelferdsmetodikken som foreslått: Welfare Quality-strukturen med fem
delskårer (God fôring 15, Godt miljø 20, God helse 30, Hensiktsmessig atferd 20, Håndtering og
slakt 15), planter som `not_applicable`, og en streng modell for norsk oppdrettsfisk der manglende
data gir lav – ikke nøytral – velferd.

## Beslutning

1. **Nye bevis-enheter i domenet:** `wq_feeding`, `wq_environment`, `wq_health`, `wq_behaviour`,
   `wq_slaughter` legges til i `EvidenceValueUnit` (kontrollert vokabular, jf. ADR 0010). Hver er en
   kildebelagt delvurdering i `[0, 100]` med basis `absolute` og dimensjon `welfare`.
2. **Resultattype med `not_applicable`:** `welfareScoreV1` returnerer
   `{ applicable: false, reason }` for ikke-animalske kategorier i stedet for en kunstig skår.
   Direkte animalsk = kategoriene `kjøtt`, `fisk_skalldyr`, `egg`, `meieri`.
3. **Streng fiskemodell:** for `fisk_skalldyr` antas manglende delskårer lave (20/100) i verdien,
   men antakelsene teller ikke i dekning/confidence (antakelser er ikke bevis). Villfanget fisk
   behandles foreløpig likt (føre-var); egne indikatorer er utsatt (forslagets åpne spørsmål 4).
4. **Konservative observasjoner:** flere bevis per delskår → laveste publiseres, spenn vises,
   samsvar inngår i confidence (samme scenariomønster som ADR 0033).
5. **Kritiske velferdsflagg:** delskår under terskel 20 gir `criticalFlags` i resultatet, som mater
   etikk-vetoet (ADR 0035) – alvorlige funn skal ikke skjules bak gode snitt.
6. **Ikke-brytende:** placeholderen `welfare@0.1.0-placeholder` står urørt; migrering er eget steg.

## Konsekvenser

- Velferd kan nå skåres kildebelagt per produksjonssystem; norske arts-/systemdata
  (Veterinærinstituttet, Mattilsynet) kan legges inn som vanlige `EvidenceItem` uten kodeendring.
- Den strenge fiskemodellen gjør at fisk uten dokumentasjon får lav verdi med confidence 0 – bedre
  dokumentasjon gir bedre skår, ikke omvendt.
- `not_applicable` i resultattypen (ikke i `Score`) holder domenemodellen uendret utenom enum-utvidelsen.

## Alternativer vurdert

- **Velferd som per-masse-bevis (per_100g):** avvist – velferd er en vurdering av produksjonssystem,
  ikke en mengde per gram; `absolute` + `[0, 100]` er riktig kontrakt.
- **Nøytral default (50) ved manglende fiskedata:** avvist eksplisitt av forslaget og repo-eier.
- **Egen `not_applicable`-status i `Score`-skjemaet:** avvist nå – resultattypen i scoring-laget
  dekker behovet uten å endre datakontrakten for alle skårer.
