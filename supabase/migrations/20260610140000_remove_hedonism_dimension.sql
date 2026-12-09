-- Fjerner 'hedonism' fra tillatte skåringsdimensjoner (speiler Zod-enumet i packages/domain;
-- se ADR 0036). Nytelse skal dekkes av fremtidige brukervurderinger (kun registrerte brukere,
-- én vurdering per bruker per oppskrift), ikke en beregnet skår. Oppdaterer KUN
-- CHECK-constraintene på evidence_items.dimension og scores.dimension. Kjøres MANUELT etter
-- tidligere migrasjoner. Ingen tilkobling fra repoet; ingen rader med 'hedonism' finnes
-- (kun eksempeldata i kode, aldri importert).
--
-- Samme drop + add-mønster som tidligere enum-speilinger (idempotent).

alter table evidence_items drop constraint if exists evidence_items_dimension_check;

alter table evidence_items add constraint evidence_items_dimension_check check (
  dimension in ('health','environment','welfare','ethics','price','availability')
) not valid;

alter table scores drop constraint if exists scores_dimension_check;

alter table scores add constraint scores_dimension_check check (
  dimension in ('health','environment','welfare','ethics','price','availability')
) not valid;
