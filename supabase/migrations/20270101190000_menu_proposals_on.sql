-- Slår på «Foreslå middager» (ADR 20270101-grm3, vedtatt av Peder 1.1.2027). Kjøres etter at koden som regner med hele
-- måltider er rullet ut. Er bryteren alt satt, for eksempel slått av igjen for hånd, blir den stående.
insert into feature_switches (name, enabled) values ('menu_proposals', true) on conflict (name) do nothing;
