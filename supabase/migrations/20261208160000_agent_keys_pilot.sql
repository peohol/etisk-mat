-- Første agentnøkler for pilot «fyll hull» (ADR 0177), godkjent av repo-eier 2026-12-08.
-- Bare SHA-256-hashen lagres; selve nøklene finnes kun utenfor repoet. Trekk tilbake med revoked_at.

insert into agent_keys (label, role, key_hash)
values ('Kunnskap – arbeid (connector)', 'koordinator', '3867553302032e99572f5680ba20a0e1caaf62be9d7e2e639972c485533e2174')
on conflict (key_hash) do nothing;
insert into agent_keys (label, role, key_hash)
values ('Kunnskap – kontroll (connector)', 'kontroll', '08dd81a0a3678fc4b2f0fc9c8bc06711151d0338947364054ca3f2fa2db39581')
on conflict (key_hash) do nothing;
