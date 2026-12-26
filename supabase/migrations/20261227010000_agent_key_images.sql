-- Egen nøkkel for ChatGPT med rollen `bilder` (ADR 0177, tillegg 2026-12-26). Rollen har bare verktøyet for
-- bildeoverføring. Bestilt av repo-eier 2026-12-26 som et avgrenset forsøk.
--
-- Rekkefølge: kjøres etter at koden som kjenner rollen er rullet ut. Bare SHA-256-hashen lagres; nøkkelen
-- finnes kun utenfor repoet. Trekk tilbake med revoked_at.

alter table agent_keys drop constraint if exists agent_keys_role_check;
alter table agent_keys add constraint agent_keys_role_check
  check (role in ('les', 'kunnskap', 'kontroll', 'koordinator', 'bilder'));

-- Køfunksjonene avgjør tilgang med denne hjelperen. En bildenøkkel har ingen kørolle, så databasen avviser
-- den som en ukjent nøkkel, uavhengig av rollekontrollen i agent-API-et.
create or replace function agent_key_role(p_key_id uuid) returns text
language sql stable as $$
  select role from agent_keys where id = p_key_id and revoked_at is null and role <> 'bilder'
$$;

insert into agent_keys (label, role, key_hash)
values ('ChatGPT – bilder (test av overføring)', 'bilder', 'fdd6c5a54c3d0ff795d5ec680393738bf76bc70c7626d69128cd47fc23c624fe')
on conflict (key_hash) do nothing;
