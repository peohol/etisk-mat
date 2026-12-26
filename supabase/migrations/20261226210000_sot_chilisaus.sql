-- #722: dagens «Chilisaus» er den søte, både i pris og næring (Matvaretabellen 10.177 «Chilisaus, søt»). Den får
-- navnet «Søt chilisaus», så den ikke forveksles med den nye «Sterk chilisaus», som legges inn av agentkøen.
--
-- Endrer bare navnet. Id, slug, pris og næring er uendret. Kan kjøres flere ganger: treffer bare det gamle navnet.

update ingredients
set canonical_name = 'Søt chilisaus', updated_at = now()
where slug = 'chilisaus' and canonical_name = 'Chilisaus';
