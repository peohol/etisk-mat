-- Måltidskalenderen, leveranse 10 «Mindre svinn»: en rest av en åpnet pakke kan krysses av som «sjekket hjemme». Uten dette
-- skilles krysset ikke fra et kjøp, og varen flytter seg til handlelista med pris. Additivt. Koden leser og skriver kolonnen
-- bare når den trengs, så den kan rulles ut først.
alter table shopping_purchases add column if not exists at_home boolean not null default false;

do $$
begin
  if to_regrole('authenticated') is not null then
    grant update (at_home) on shopping_purchases to authenticated;
  end if;
end $$;
