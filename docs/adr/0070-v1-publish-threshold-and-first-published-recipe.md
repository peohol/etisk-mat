# ADR 0070: v1-publiseringsterskel og første publiserte oppskrift

- Status: Akseptert
- Dato: 2026-06-13
- Relatert: ADR 0022/0065 (publiseringsgate), ADR 0059 (omtrentlig skåring med «grovt estimert»),
  ADR 0069 (miljøskår i pipelinen), ADR 0061 (skåring)

## Kontekst

Publiseringsgaten krevde samlet confidence ≥ 0,6 på den svakeste dimensjonen. Men helse-
oppskriftsskårens confidence er STRUKTURELT begrenset til ~0,47–0,55 så lenge bare 2 av 5 helse-
delskårer har bevistyper (matrise/prosessering, biotilgjengelighet og matgruppe-utfall mangler ennå).
Med 0,6 ville derfor ALDRI noen oppskrift kunne publiseres, uansett hvor mye kildebelagt data vi
samler. Gaten var ikke en kvalitetskontroll lenger – den var en mur.

Repo-eier tok beslutningen (se økt-logg): senk baren til et bevisst, lavere v1-nivå og la godt dekkede
retter publiseres ÆRLIG MERKET som «grovt estimert» (ADR 0059), framfor å skjule dem.

## Beslutning

`MIN_PUBLISH_CONFIDENCE` settes til **0,4** (fra 0,6) som en dokumentert v1-verdi. Begrunnelse:

- En godt dekket plantebasert rett lander rundt **0,47** samlet (helse bindende, ~0,47; miljø ~0,56–0,64;
  etikk ~0,51–0,55) – den klarer 0,4 med margin.
- Tynt dekkede retter holdes fortsatt igjen: en rett med animalske ingredienser uten dyrevelferdsbevis
  får welfare-confidence 0 → samlet ≈ 0 (lasagnen), og en rett der miljø-tunge ingredienser mangler
  miljøbevis faller under 0,4. Gaten skiller altså fortsatt godt fra dårlig dekket.
- Ærligheten ivaretas av visningen: publiserte skårer med lav confidence merkes «grovt estimert» med
  tilde og forbehold (ADR 0059), aldri som presise tall.

Terskelen heves igjen når flere helse-delskår-bevistyper løfter confidence-taket.

## Konsekvens: første publiserte oppskrift

Med terskelen på plass kjøres en ekte, enkel plantebasert rett – **«Rød linsegryte med gulrot»**
(repo-eiers egen oppskrift: røde linser, gulrot, løk, rapsolje, salt) – hele veien gjennom pipelinen
til `published`. Alle ingrediensene er kildebelagte (Matvaretabellen for ernæring, Poore & Nemecek /
AGRIBALYSE / DeDuCE for miljø), massedekning 100 %, dyrevelferd `not_applicable` (plantebasert). Det er
plattformens første publiserte, kildebelagte oppskrift – ærlig merket som et grovt anslag.
