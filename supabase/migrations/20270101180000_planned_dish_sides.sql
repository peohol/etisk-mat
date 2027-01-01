-- Tilbehøret til en planlagt rett, leveranse 5 (docs/plans/hele-maltider.md). Additivt, og tas i bruk av en senere utrulling.
--
-- Null er standardtilbehøret til retten, så en ny vurdering av retten gjelder også det som alt er planlagt. Ellers akkurat
-- det brukeren har valgt, og en tom liste er uten tilbehør. Id-ene er de i MEAL_SIDES.

alter table planned_dishes add column if not exists sides text[]
  constraint planned_dishes_sides_check check (
    cardinality(sides) <= 10 and array_position(sides, null) is null and length(array_to_string(sides, '')) <= 400
  );

do $$
begin
  if to_regprocedure('auth.uid()') is null then
    raise notice 'auth.uid() finnes ikke (vanlig Postgres). Hopper over tilgangen for brukerne.';
    return;
  end if;
  grant update (sides) on planned_dishes to authenticated;
end $$;
