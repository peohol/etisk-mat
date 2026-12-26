-- Dataretting: databasens kopi av honning får samme tetthet som koden regner med (#694).
--
-- Raden ble kopiert fra korpuset før skjemål over 1,6 g/ml ble avvist (tillegg i ADR 0126). Den sier
-- 2,2 g/ml fra en toppet teskje (11 g). Riktig er spiseskjemålet: 22 g / 15 ml = 1,4667 g/ml. Skåring, pris
-- og ingrediensside leser korpuset og er alt riktige; bare agentenes `get_ingredient` viser kopien.
-- Kopieringen endrer aldri rader som finnes, så raden må rettes her.
--
-- Bundet og idempotent: treffer bare honning (Matvaretabellen 09.003) med den gamle verdien. Finnes ikke
-- raden (lokal database, CI), gjør migrasjonen ingenting. Kan kjøres før og etter utrulling.
update evidence_items e
set claim = replace(e.claim, 'Tetthet 2.2 g/ml utledet av porsjonsmål (1 teskje = 11 g (5 ml)',
                             'Tetthet 1.4667 g/ml utledet av porsjonsmål (1 spiseskje = 22 g (15 ml)')
from ingredients i
where i.slug = 'honning'
  and e.subject_type = 'ingredient'
  and e.subject_id = i.id
  and e.claim = 'Tetthet 2.2 g/ml utledet av porsjonsmål (1 teskje = 11 g (5 ml), Matvaretabellen, matvare 09.003).';

update attribute_provenance a
set value = 1.4667,
    notes = replace(a.notes, '1 teskje = 11 g (5 ml)', '1 spiseskje = 22 g (15 ml)')
from ingredients i
where i.slug = 'honning'
  and a.subject_type = 'ingredient'
  and a.subject_id = i.id
  and a.attribute = 'densityGramPerMl'
  and a.value = 2.2;

update ingredients
set density_gram_per_ml = 1.4667, updated_at = now()
where slug = 'honning'
  and density_gram_per_ml = 2.2;
