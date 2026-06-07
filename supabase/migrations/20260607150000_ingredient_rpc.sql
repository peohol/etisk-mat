-- Fase 8B-2B (P1-fiks): atomisk lagring av ingrediens + bevis-koblinger.
-- Kjøres MANUELT etter 20260607140000_ingredients.sql. Ingen tilkobling fra repoet.
--
-- Hele funksjonskroppen kjører i én transaksjon: feiler en del (FK/CHECK/PK), rulles ALT
-- tilbake, slik at vi aldri etterlater en ingrediensrad uten gyldige bevis-koblinger.
-- evidenceIds behandles som et sett (SELECT DISTINCT) – duplikater har ingen domeneverdi.
--
-- Sikkerhet: SECURITY INVOKER. Ment KUN for server-side bruk via service-role (som omgår RLS).
-- EXECUTE trekkes tilbake fra PUBLIC (verken anon eller authenticated kan kalle funksjonene)
-- og gis eksplisitt til service_role for server-side bruk via repository-laget.

create or replace function insert_ingredient_with_evidence(ingredient jsonb, evidence_ids uuid[])
returns void
language plpgsql
security invoker
as $$
declare
  v_id uuid := (ingredient->>'id')::uuid;
begin
  insert into ingredients (
    id, canonical_name, slug, category, density_gram_per_ml, gram_per_piece,
    description, status, is_example_data, created_at, updated_at
  ) values (
    v_id,
    ingredient->>'canonical_name',
    ingredient->>'slug',
    ingredient->>'category',
    (ingredient->>'density_gram_per_ml')::double precision,
    (ingredient->>'gram_per_piece')::double precision,
    ingredient->>'description',
    ingredient->>'status',
    (ingredient->>'is_example_data')::boolean,
    (ingredient->>'created_at')::timestamptz,
    (ingredient->>'updated_at')::timestamptz
  );

  insert into ingredient_evidence (ingredient_id, evidence_id)
  select v_id, e from (select distinct e from unnest(evidence_ids) as t(e)) d;
end;
$$;

create or replace function upsert_ingredient_with_evidence(ingredient jsonb, evidence_ids uuid[])
returns void
language plpgsql
security invoker
as $$
declare
  v_id uuid := (ingredient->>'id')::uuid;
begin
  insert into ingredients (
    id, canonical_name, slug, category, density_gram_per_ml, gram_per_piece,
    description, status, is_example_data, created_at, updated_at
  ) values (
    v_id,
    ingredient->>'canonical_name',
    ingredient->>'slug',
    ingredient->>'category',
    (ingredient->>'density_gram_per_ml')::double precision,
    (ingredient->>'gram_per_piece')::double precision,
    ingredient->>'description',
    ingredient->>'status',
    (ingredient->>'is_example_data')::boolean,
    (ingredient->>'created_at')::timestamptz,
    (ingredient->>'updated_at')::timestamptz
  )
  on conflict (id) do update set
    canonical_name = excluded.canonical_name,
    slug = excluded.slug,
    category = excluded.category,
    density_gram_per_ml = excluded.density_gram_per_ml,
    gram_per_piece = excluded.gram_per_piece,
    description = excluded.description,
    status = excluded.status,
    is_example_data = excluded.is_example_data,
    created_at = excluded.created_at,
    updated_at = excluded.updated_at;

  delete from ingredient_evidence where ingredient_id = v_id;

  insert into ingredient_evidence (ingredient_id, evidence_id)
  select v_id, e from (select distinct e from unnest(evidence_ids) as t(e)) d;
end;
$$;

revoke execute on function insert_ingredient_with_evidence(jsonb, uuid[]) from public;
revoke execute on function upsert_ingredient_with_evidence(jsonb, uuid[]) from public;

-- Gi service_role (server-side) lov til å kalle funksjonene. anon/authenticated får IKKE EXECUTE.
grant execute on function insert_ingredient_with_evidence(jsonb, uuid[]) to service_role;
grant execute on function upsert_ingredient_with_evidence(jsonb, uuid[]) to service_role;
