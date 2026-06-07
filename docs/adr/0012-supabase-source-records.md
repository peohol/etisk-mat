# ADR 0012: Første Supabase-integrasjon avgrenset til SourceRecord

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

Persistensdesignet (ADR 0011) er klart. Vi vil koble inn Supabase på tryggest mulig måte
og validere mønsteret før vi tar resten av databasen – derfor avgrenser vi første
integrasjon til kilderegisteret (`source_records`).

## Beslutning

- **Avhengighet:** `@supabase/supabase-js`. En server-side klientfabrikk
  (`createSupabaseServerClient`) som leser env ved kall (ikke ved import) og bruker
  service-role. Klienten skal **aldri** brukes i browser/klientkode.
- **Migration:** kun `source_records` (Supabase migration, kjøres manuelt). `uuid` PK,
  `text` + `CHECK` for enums, approved-invarianten som `CHECK` med `cardinality(...) > 0`.
  RLS aktivert uten policyer ⇒ kun service-role (server-side) har tilgang inntil en egen
  auth/RLS-fase.
- **Repository:** `SupabaseSourceRecordRepository implements Repository<SourceRecord>`:
  1. `save`/`upsert` tar `unknown` og validerer mot SourceRecord-skjemaet (Zod) først.
  2. ID-policy håndheves (`idMeetsPolicy` + `DEFAULT_PRODUCTION_POLICY`): produksjon krever
     UUID; fixture-ID-er avvises i produksjonskontekst.
  3. Skriving/lesing går via en tynn `SourceRecordRowStore`-port; en Supabase-adapter
     (`createSupabaseSourceRecordStore`) implementerer porten.
  4. Returnerer validerte domenetyper, aldri rå databaserader.
- **Testbarhet uten hemmeligheter:** porten injiseres, så repository-logikken testes med en
  in-memory fake. CI trenger verken Supabase-prosjekt eller nøkler.
- **`.env.example`:** `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (+ kommenterte
  anon/public for senere). Ingen hemmeligheter i repoet.

## Konsekvenser

- Mønsteret (valider → krev UUID → skriv via port → returner domenetype) er bevist på én
  tabell og kan gjentas for resten i Fase 8B-2.
- Service-role + RLS-uten-policyer gir en trygg server-only default; reelle RLS-policyer
  kommer i en egen fase.
- Repoet kobler fortsatt ikke til noen database; migrasjon og tilkobling skjer manuelt med
  egne credentials.

## Alternativer vurdert

- **Koble alle tabeller samtidig:** forkastet – for stor risiko i ett steg.
- **Binde repository direkte til `SupabaseClient`:** forkastet – vanskeligere å teste uten
  hemmeligheter; porten gir en ren testflate.
- **Public/anon writes:** forkastet – all skriving er server-side via repository-laget.
