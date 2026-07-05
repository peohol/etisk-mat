-- Admin-overlegg for å slette katalog-/korpus-ingredienser (Matvaretabellen + pipeline-utkast,
-- ADR 0167). Katalog-ingrediensene vises fra committede fixtures (ADR 0133/0143/0157), ikke fra en
-- levende ingrediensrad admin alene kan fjerne, så «slett» kan ikke redigere/fjerne en fixture. I
-- stedet lagrer vi én liten overleggspost per slettet ingrediens, som filtreres bort ved bygging av
-- katalogen. Permanent (speiler oppskriftenes `deleted`-tilstand, ADR 0085) – ingen gjenoppretting fra
-- flaten.
--
-- `ingredient_key` er ingrediensens FIXTURE-id (f.eks. «ing-mvt-yoghurt»), samme id katalogen selv
-- bruker – ikke UUID-en den ev. er lagret under i `ingredients`. Radens blotte eksistens BETYR slettet
-- (ingen egen state-kolonne trengs – det finnes bare én tilstand).
--
-- RLS er aktivert UTEN policyer (server-only via service_role), konsistent med øvrige admin-tabeller
-- (f.eks. recipe_admin_state). Kjøres MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet.

create table if not exists ingredient_admin_state (
  ingredient_key text primary key,
  created_at timestamptz not null default now()
);
alter table ingredient_admin_state enable row level security;
