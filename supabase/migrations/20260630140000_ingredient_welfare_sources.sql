-- ADR 0131-speil for kildedyr-klassifisering (ADR 0136/0138): redigerbart kildedyr-register i databasen.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml). Ingen tilkobling fra repoet.
--
-- Bakgrunn: dyrevelferd følger KILDEDYRET per ingrediens (ADR 0136). Hvilket dyr en ingrediens stammer
-- fra (`IngredientWelfareSource`) var et kuratert KODE-register (`INGREDIENT_WELFARE_SOURCES`) + en
-- agent-foreslått, auto-innhentet fixture (ADR 0138). Denne tabellen gjør klassifiseringene redigerbare
-- uten kode via admin-UI, med samme «DB vinner, fall tilbake til seed»-mønster som datalån (ADR 0131)
-- og live-substitusjoner/-vurderinger (`unionIngredientWelfareSources` i @etisk-mat/domain).
--
-- `ingredient_id` er ingrediensen som klassifiseres og primærnøkkel: ÉN klassifisering per ingrediens.
-- Den kan være et pipeline-utkast (lesbar id, f.eks. "ing-mvt-cheddar"), så vi bruker `text` og bevisst
-- INGEN hard FK til `ingredients`. `source_animal` er bundet til WelfareSourceAnimal-vokabularet via en
-- CHECK (oppdiktet/ikke-rubrikk-dekt dyr som gris/kylling avvises – prinsipp 9: modellen tolker kun
-- tekst, tallene er deterministiske). `provenance_run_id` sporer en agent-foreslått klassifisering
-- tilbake til kjøringen (ADR 0138); null for kode-seedede/manuelle.
--
-- RLS er aktivert UTEN policyer (server-only via service_role), konsistent med øvrige admin-tabeller.

create table if not exists ingredient_welfare_sources (
  ingredient_id     text primary key,
  source_animal     text not null,
  rationale         text not null,
  provenance_run_id text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- Bundet til WelfareSourceAnimal-vokabularet (ADR 0136/0137). Hold i synk med domeneskjemaet.
  constraint ingredient_welfare_sources_source_animal_vocab
    check (source_animal in ('melkeku', 'verpehøne', 'oppdrettslaks', 'sau', 'lam', 'geit'))
);
alter table ingredient_welfare_sources enable row level security;

-- Idempotent: sørg for at en allerede-opprettet tabell (DEV fra første kjøring) også får defaultene.
alter table ingredient_welfare_sources alter column created_at set default now();
alter table ingredient_welfare_sources alter column updated_at set default now();

-- Atomisk upsert av ÉN klassifisering (samtidighetstrygt – én rad, ingen les-endre-skriv). `welfare` er
-- en validert IngredientWelfareSource (domeneform, camelCase); repository-laget validerer mot Zod FØR
-- kallet. SECURITY INVOKER; EXECUTE kun til service_role.
create or replace function upsert_ingredient_welfare_source(welfare jsonb)
returns void
language plpgsql
security invoker
as $$
begin
  insert into ingredient_welfare_sources (
    ingredient_id, source_animal, rationale, provenance_run_id, created_at, updated_at
  )
  values (
    welfare->>'ingredientId',
    welfare->>'sourceAnimal',
    welfare->>'rationale',
    case when welfare ? 'provenanceRunId' then welfare->>'provenanceRunId' else null end,
    now(),
    now()
  )
  on conflict (ingredient_id) do update set
    source_animal     = excluded.source_animal,
    rationale         = excluded.rationale,
    provenance_run_id = excluded.provenance_run_id,
    updated_at        = now();
end;
$$;

-- Sletter ÉN klassifisering (no-op hvis den ikke finnes). SECURITY INVOKER; EXECUTE kun til service_role.
create or replace function delete_ingredient_welfare_source(p_ingredient_id text)
returns void
language plpgsql
security invoker
as $$
begin
  delete from ingredient_welfare_sources where ingredient_id = p_ingredient_id;
end;
$$;

revoke execute on function upsert_ingredient_welfare_source(jsonb) from public;
grant execute on function upsert_ingredient_welfare_source(jsonb) to service_role;
revoke execute on function delete_ingredient_welfare_source(text) from public;
grant execute on function delete_ingredient_welfare_source(text) to service_role;
