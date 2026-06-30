# ADR 0139: `NOT VALID` på value_unit-CHECK-migrasjonene (idempotent replay)

- Status: Akseptert
- Dato: 2026-06-30
- Relatert: ADR 0024/0124/0138 (run_type-CHECK-migrasjoner med `NOT VALID`), ADR 0133 (korpus-seed
  til DEV), `docs/runbooks/migrate-supabase-agent.md`

## Kontekst

Den autonome DEV-migreringsworkflowen (`migrate-supabase-development.yml`) kjører `migrate:supabase:
development`, som **replayer ALLE migrasjonene i rekkefølge** hver gang (ikke inkrementelt). Hver
migrasjon er ment å være idempotent.

`evidence_items.value_unit`-CHECK-en er utvidet trinnvis over mange migrasjoner (20260607210000 →
20260621120000): hver dropper den eksisterende CHECK-en og legger den til på nytt med en bredere
enhetsliste. Disse `add constraint … check (…)`-setningene manglet `NOT VALID`, så de validerer ALLE
eksisterende rader idet constrainten gjenopprettes.

Etter at korpus-seeden (ADR 0133) la inn `evidence_items`-rader med de NYESTE enhetene (f.eks. `wq_*`,
`ctue_ecotox`, `biodiversity_risk`), feilet replay: en MELLOMLIGGENDE migrasjon (20260607210000)
gjenoppretter CHECK-en med en SMALERE liste som de seedede radene bryter – «check constraint
\"evidence_items_value_unit_check\" is violated by some row». Dette blokkerte HELE DEV-migreringen
(stoppet på migrasjon 10 av 48), inkludert nyere migrasjoner.

Mot en TOM database (CI-jobben «Migrations» mot ephemeral Postgres) er det ingen rader å validere, så
feilen oppstod kun mot en populert DB – derfor var den usynlig i CI.

## Beslutning

Legg `NOT VALID` på `add constraint evidence_items_value_unit_check`-setningene i alle de sju
value_unit-CHECK-migrasjonene (20260607210000, 20260610130000, 20260610150000, 20260610160000,
20260610170000, 20260611130000, 20260621120000) – samme mønster som run_type-CHECK-migrasjonene
allerede bruker. `NOT VALID` hopper over re-validering av EKSISTERENDE rader når constrainten
opprettes; nye/oppdaterte rader håndheves fortsatt. Da blir replay idempotent også mot en populert DB.

Kun value_unit-kjeden trengte fiksen: dimensjons-CHECK-migrasjonene (fjerning av hedonism/availability)
KRYMPET settet, så mellomliggende lister er supersett av dagens data (replay er trygg), og
ingrediens­kategori-CHECK-en er den nyeste (ingen senere utvidelse). Disse er derfor uendret.

## Konsekvenser

- DEV-migreringsworkflowen kan kjøre alle migrasjonene mot den populerte DEV-databasen igjen, så nye
  migrasjoner (f.eks. `welfare_source_classification`-run-typen, ADR 0138) faktisk når frem.
- Den endelige value_unit-CHECK-en er teknisk `NOT VALID`, men håndhever fortsatt nye innsettinger
  (samme aksepterte avveining som run_type-migrasjonene). En egen full validering kan kjøres senere ved
  behov (`VALIDATE CONSTRAINT`) når dataene er kjent rene.
- Ingen kode-/skjemaendring utover migrasjons-SQL; ingen domeneendring.
