-- #638: navnene butikkene bruker, foreslått av Kunnskap og kontrollert uavhengig 26.12.2026
-- (https://github.com/peohol/etisk-mat/issues/638#issuecomment-8085998159).
--
-- Kjøres MOT DEV via GitHub Actions. Kan kjøres flere ganger; navn som finnes, røres ikke.

-- Ekte synonymer: samme ingrediens, også når ordet står i en oppskrift.
insert into ingredient_aliases (id, ingredient_id, alias)
select gen_random_uuid(), i.id, n.alias
  from (values
    ('bulgurgryn', 'bulgur'),
    ('kajennepepper', 'cayennepepper'),
    ('kjernemelk', 'kjernemjølk'),
    ('pak-choi', 'pak choy'),
    ('matolje', 'matolje'),
    ('parmesan', 'parmigiano reggiano')
  ) as n (slug, alias)
  join ingredients i on i.slug = n.slug
on conflict do nothing;

-- Søkeord: finner riktige varer, men er ikke det samme som ingrediensen.
insert into ingredient_search_terms (ingredient_id, term, created_by)
select i.id, n.term, 'migrasjon 20261226140000 (#638)'
  from (values
    ('hermetiske-tomater', 'tomater hakkede'),
    ('plantebasert-middagsdeig', 'plantebasert deig'),
    ('vineddik', 'rødvinseddik'),
    ('vineddik', 'hvitvinseddik'),
    ('korianderfro', 'koriander malt')
  ) as n (slug, term)
  join ingredients i on i.slug = n.slug
on conflict do nothing;
