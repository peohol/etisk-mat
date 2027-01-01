-- Opplysninger om retter til menyplanleggingen: tid, vanskelighet, hovedråvare, kjøkken og rester.
-- Kjøres mot DEV via GitHub Actions (migrate-supabase-development.yml). Additivt: én ny tabell og én ny funksjon.
-- Koden som kjører fra før, leser dem ikke, og ny kode tåler at tabellen mangler.
--
-- En agent foreslår (awaiting_review), og en kontrollør med en annen nøkkel godkjenner eller underkjenner. Det som var
-- godkjent fra før, gjelder til det nye er godkjent, og beholdes så som `replaced`. Innholdet i `facts` valideres av
-- `RecipeMenuFacts` i packages/domain. `recipe_id` er oppskriftens faste id (som i filene), bevisst uten FK.

create table if not exists recipe_menu_facts (
  id              uuid primary key default gen_random_uuid(),
  recipe_id       text not null check (length(recipe_id) between 1 and 200),
  facts           jsonb not null check (jsonb_typeof(facts) = 'object'),
  basis           text not null check (length(basis) between 1 and 20000),
  steps_version   text not null check (length(steps_version) between 1 and 64),
  status          text not null default 'awaiting_review'
    check (status in ('awaiting_review', 'approved', 'rejected', 'replaced')),
  proposed_by     text not null check (length(proposed_by) between 1 and 120),
  proposed_by_key uuid not null references agent_keys (id),
  proposed_at     timestamptz not null default now(),
  reviewed_by     text check (length(reviewed_by) between 1 and 120),
  reviewed_by_key uuid references agent_keys (id),
  reviewed_at     timestamptz,
  review_note     text check (length(review_note) between 1 and 2000),
  constraint recipe_menu_facts_review_consistency check (
    (status = 'awaiting_review') = (reviewed_by is null)
    and (reviewed_by is null) = (reviewed_by_key is null)
    and (reviewed_by is null) = (reviewed_at is null)
    and (reviewed_by is null) = (review_note is null)
  ),
  constraint recipe_menu_facts_independent_review check (reviewed_by_key <> proposed_by_key)
);
alter table recipe_menu_facts enable row level security;

-- Høyst ett forslag til kontroll og én gjeldende vurdering per oppskrift.
create unique index if not exists recipe_menu_facts_current_uq
  on recipe_menu_facts (recipe_id, status) where status in ('awaiting_review', 'approved');
create index if not exists recipe_menu_facts_proposed_by_key_idx on recipe_menu_facts (proposed_by_key);
create index if not exists recipe_menu_facts_reviewed_by_key_idx on recipe_menu_facts (reviewed_by_key);

-- Avgjør ett forslag i én transaksjon. Avvisninger returneres som tilstand. Samme svar en gang til endrer ingenting.
create or replace function review_recipe_menu_facts(
  p_id uuid, p_approve boolean, p_key_id uuid, p_reviewer text, p_note text
) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  v_row recipe_menu_facts;
  v_status text := case when p_approve then 'approved' else 'rejected' end;
begin
  if agent_key_role(p_key_id) is distinct from 'kontroll' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  select * into v_row from recipe_menu_facts where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if v_row.status = v_status and v_row.reviewed_by_key = p_key_id then
    return jsonb_build_object('ok', true);
  end if;
  if v_row.status <> 'awaiting_review' then
    return jsonb_build_object('ok', false, 'code', 'already_decided');
  end if;
  if v_row.proposed_by_key = p_key_id then
    return jsonb_build_object('ok', false, 'code', 'same_agent');
  end if;
  if p_approve then
    update recipe_menu_facts set status = 'replaced'
      where recipe_id = v_row.recipe_id and status = 'approved';
  end if;
  update recipe_menu_facts
    set status = v_status, reviewed_by = p_reviewer, reviewed_by_key = p_key_id, reviewed_at = now(),
        review_note = p_note
    where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- Bare serveren (service_role) når tabellen og funksjonen.
do $$
declare
  grantee text;
begin
  revoke all on recipe_menu_facts from public;
  revoke all on function review_recipe_menu_facts(uuid, boolean, uuid, text, text) from public;
  foreach grantee in array array['anon', 'authenticated'] loop
    if to_regrole(grantee) is not null then
      execute format('revoke all on recipe_menu_facts from %I', grantee);
      execute format(
        'revoke all on function review_recipe_menu_facts(uuid, boolean, uuid, text, text) from %I', grantee);
    end if;
  end loop;
  if to_regrole('service_role') is not null then
    revoke all on recipe_menu_facts from service_role;
    grant select, insert, update on recipe_menu_facts to service_role;
    grant execute on function review_recipe_menu_facts(uuid, boolean, uuid, text, text) to service_role;
  end if;
end $$;
