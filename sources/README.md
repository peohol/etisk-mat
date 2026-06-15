# Kildefiler (rådokumenter)

Originaldokumentene bak de **menneskelig godkjente** miljø- og dyrevelferdskildene. Disse er
*referansegrunnlaget* – verdier herfra transkriberes manuelt til kildebelagte `EvidenceItem`
(se `apps/web/src/data/sourced-impact.ts`), med sporbar sitering. Godkjenningsprotokoller ligger i
`docs/source-policy/reviews/`.

## Poore & Nemecek (2018) – miljø/LCA (`environment`)

> J. Poore & T. Nemecek, «Reducing food's environmental impacts through producers and consumers»,
> *Science* 360(6392):987–992 (2018). DOI: 10.1126/science.aaq0216.
> Godkjent kilde: `src-poore-nemecek-2018` (review: `docs/source-policy/reviews/poore-nemecek-2018.md`).

| Fil | Hva det er |
| --- | --- |
| `poore-nemecek-2018-science-fulltext.pdf` | Selve artikkelen (fulltekst). |
| `poore-nemecek-2018-supplementary-materials.pdf` | Supplerende materiale (metode, tabeller). |
| `poore-nemecek-2018-supplementary-materials-revision1.pdf` | Revidert utgave av supplerende materiale. |
| `poore-nemecek-2018-dataset-s1-studies.xls` | Datasett S1: inkluderte/ekskluderte studier og referanser. |
| `poore-nemecek-2018-dataset-s2-results.xls` | **Datasett S2: resultattabellene** – per-produkt LCA-indikatorer (areal, klimagass, vann, forsuring, eutrofiering) med persentiler. Arket «Results - Retail Weight» er primærkilden for de importerte tallene (kolonnen «Mean»). |

**Brukt** (per kg produkt, «Results - Retail Weight», Mean): areal (m²/kg), klimagass (kg CO₂e/kg),
forsuring (g SO₂e/kg), eutrofiering (g PO₄e/kg) og knapphetsvektet vann (L-ekv/kg). Hele tabellen
(43 produktkategorier) er trukket ut til et committet, verifisert snapshot
(`packages/impact/src/fixtures/poore-nemecek-retail-weight.json`, via
`packages/impact/scripts/extract-poore-nemecek.py`). Miljø-innhentingsagenten mapper hver ingrediens
til en produktkategori (ADR 0074).

## Veterinærinstituttet – Fiskehelserapporten 2025 (`animal_welfare`)

> Veterinærinstituttet, *Fiskehelserapporten 2025*.
> Godkjent kilde: `src-veterinaerinstituttet-fiskehelse`
> (review: `docs/source-policy/reviews/veterinaerinstituttet-fiskehelse.md`).

| Fil | Hva det er |
| --- | --- |
| `fiskehelserapporten-2025.pdf` | Årlig fiskehelse-/velferdsrapport for norsk akvakultur. |

**Sentrale tall (2025, sjøfase), s. 7–8:** beregnet dødelighetsrisiko **14,2 % for laks** (17,0 % for
regnbueørret); **54,8 millioner laks** døde i sjøfasen («dødfisk»-kategorien), 67,5 mill. laks tapt
totalt inkl. andre kategorier. Hovedårsaker bl.a. sår, behandlings-/håndteringsrelatert dødelighet,
infeksjons- og miljøforhold; 12,7 mill. døde rensefisk. Disse funnene ligger til grunn for den
(foreløpige, konservative) avbildningen til `wq_*`-velferdsdelskårer – se review-dokumentet.

## FAO/INFOODS Density Database – tetthet/omregning (`density`)

> FAO/INFOODS, *Density Database Version 2.0*, Rome, 2012. E-ISBN 978-92-5-107346-9.
> Godkjent kilde: `src-fao-infoods-density`
> (review: `docs/source-policy/reviews/fao-infoods-density.md`; ADR 0082).

| Fil | Hva det er |
| --- | --- |
| `FAO INFOODS Density Database Version 2.0 (2012).pdf` | Internasjonal sammenstilling av tetthet/spesifikk vekt (g/ml) for matvarer og væsker. Grunnlag for sporbar `ml`→`g`-omregning (`densityGramPerMl`, ADR 0006). |
| `food_density_table.csv` | Repo-eier-konvertert CSV av tabellen i PDF-en (matvarenavn, tetthet g/ml, spesifikk vekt). PDF-en selv er ikke maskinlesbar (subset-fonter). Trekkes ut til et committet, hashet snapshot i `@etisk-mat/density` (ADR 0083). |

**Lisens:** «© FAO 2012. All rights reserved» – **ikke** en åpen/CC-lisens. Ikke-kommersiell bruk
gratis på forespørsel; kommersiell reproduksjon kan kreve gebyr. Godkjenningen hviler på at numeriske
**tetthetsverdier er fysiske faktaopplysninger** (ikke opphavsrettsbeskyttet): kun enkeltverdier vi
trenger transkriberes manuelt MED kildehenvisning til FAO/INFOODS – samme faktatall-prinsipp som for
Poore & Nemecek. Re-vurder rettighetene før en eventuell bred kommersiell reproduksjon av tabellverket.

## Viktig

- Filene er **rådokumenter for referanse/sitering**, ikke noe appen leser i runtime. Ingen
  scraping/API; ingen automatisk parsing i drift.
- Hver importert verdi skal kunne spores hit (kilde + tabell/side/årgang).
