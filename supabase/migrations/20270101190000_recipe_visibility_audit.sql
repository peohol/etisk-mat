-- Skjul og vis en oppskrift igjen, med historikk (#612, ADR 0085).
-- Kjøres mot DEV via GitHub Actions (migrate-supabase-development.yml). Additivt: én ny tabell og én ny funksjon.
-- Koden som kjører fra før, skriver fortsatt rett til `recipe_admin_state` og merker ingenting.
--
-- `recipe_admin_state` sier hvordan det er nå. Å vise en oppskrift igjen fjerner raden der, så hvem som skjulte den og
-- når, forsvant. Her står hver endring for seg, og den skrives i samme transaksjon som endringen. Ingen rad rettes eller
-- slettes, og selve oppskriften røres aldri.

create table if not exists recipe_visibility_audit (
  id          uuid primary key default gen_random_uuid(),
  recipe_slug text not null check (length(recipe_slug) between 1 and 200),
  event       text not null check (event in ('hidden', 'restored', 'deleted')),
  reviewed_by text check (length(reviewed_by) between 1 and 320),
  note        text check (length(note) between 1 and 2000),
  recorded_at timestamptz not null default now()
);
alter table recipe_visibility_audit enable row level security;
create index if not exists recipe_visibility_audit_slug_idx
  on recipe_visibility_audit (recipe_slug, recorded_at desc);

-- Oppskriftene som alt er skjult eller slettet, får starten på historikken sin. Gjentatt kjøring legger ikke til noe.
insert into recipe_visibility_audit (recipe_slug, event, reviewed_by, note, recorded_at)
select s.recipe_slug, s.state, s.reviewed_by, s.note, s.updated_at
from recipe_admin_state s
where not exists (select 1 from recipe_visibility_audit a where a.recipe_slug = s.recipe_slug);

-- Den ene veien til å endre synligheten. En permanent sletting kan ikke angres, heller ikke ved å skjule på nytt.
-- Samme valg en gang til endrer ingenting og gir ingen ny linje i historikken.
create or replace function set_recipe_visibility(
  p_slug text, p_action text, p_actor text, p_note text
) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  v_current text;
  v_next text;
begin
  if p_action is null or p_action not in ('hide', 'restore', 'delete') then
    raise exception 'Ukjent handling: %', p_action;
  end if;
  v_next := case p_action when 'hide' then 'hidden' when 'delete' then 'deleted' end;

  -- En synlig oppskrift har ingen rad å låse, så låsen gjelder adressen.
  perform pg_advisory_xact_lock(hashtextextended('recipe_visibility:' || p_slug, 0));
  select state into v_current from recipe_admin_state where recipe_slug = p_slug;

  if v_current is not distinct from v_next then
    return jsonb_build_object('ok', true, 'changed', false);
  end if;
  if v_current = 'deleted' then
    return jsonb_build_object('ok', false, 'code', 'deleted');
  end if;

  if v_next is null then
    delete from recipe_admin_state where recipe_slug = p_slug;
  else
    insert into recipe_admin_state (recipe_slug, state, reviewed_by, note)
    values (p_slug, v_next, p_actor, p_note)
    on conflict (recipe_slug) do update
      set state = excluded.state, reviewed_by = excluded.reviewed_by, note = excluded.note, updated_at = now();
  end if;
  insert into recipe_visibility_audit (recipe_slug, event, reviewed_by, note)
  values (p_slug, coalesce(v_next, 'restored'), p_actor, p_note);
  return jsonb_build_object('ok', true, 'changed', true);
end $$;

-- Bare serveren (service_role) når tabellen og funksjonen, og den kan ikke rette eller slette historikk.
do $$
declare
  grantee text;
begin
  revoke all on recipe_visibility_audit from public;
  revoke all on function set_recipe_visibility(text, text, text, text) from public;
  foreach grantee in array array['anon', 'authenticated'] loop
    if to_regrole(grantee) is not null then
      execute format('revoke all on recipe_visibility_audit from %I', grantee);
      execute format('revoke all on function set_recipe_visibility(text, text, text, text) from %I', grantee);
    end if;
  end loop;
  if to_regrole('service_role') is not null then
    revoke all on recipe_visibility_audit from service_role;
    grant select, insert on recipe_visibility_audit to service_role;
    grant execute on function set_recipe_visibility(text, text, text, text) to service_role;
  end if;
end $$;
