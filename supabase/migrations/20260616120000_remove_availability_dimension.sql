-- Fjerner 'availability' (tilgjengelighet) fra tillatte skåringsdimensjoner (speiler Zod-enumet i
-- packages/domain; se ADR 0089). Vi har ikke data på tilgjengelighet og forventer ikke å få det,
-- så dimensjonen fjernes helt fra appen. Oppdaterer KUN CHECK-constraintene på
-- evidence_items.dimension og scores.dimension. Kjøres MANUELT etter tidligere migrasjoner.
-- Ingen tilkobling fra repoet; ingen rader med 'availability' finnes (kun eksempeldata i kode,
-- aldri importert). De defensive slettingene er derfor no-ops, men gjør re-tilføyingen av
-- constraintene trygg om en strø-rad skulle finnes.
--
-- Samme drop + add-mønster som tidligere enum-speilinger (idempotent).

delete from evidence_items where dimension = 'availability';
delete from scores where dimension = 'availability';

alter table evidence_items drop constraint if exists evidence_items_dimension_check;

alter table evidence_items add constraint evidence_items_dimension_check check (
  dimension in ('health','environment','welfare','ethics','price')
) not valid;

alter table scores drop constraint if exists scores_dimension_check;

alter table scores add constraint scores_dimension_check check (
  dimension in ('health','environment','welfare','ethics','price')
) not valid;
