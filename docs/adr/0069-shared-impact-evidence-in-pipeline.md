# ADR 0069: Delt miljø-/velferds-evidens og miljøskår i pipelinen

- Status: Akseptert
- Dato: 2026-06-13
- Relatert: ADR 0057 (bevisinnsamling), ADR 0061 (skåring), ADR 0033/0037 (miljøformel),
  ADR 0022/0065 (publiseringsgate)

## Kontekst

Pipelinen skåret hittil bare HELSE: bevissteget hentet ernæringsbevis fra Matvaretabellen, og
skåringssteget fikk derfor aldri miljøbevis – så miljø- og etikkskår ble aldri beregnet for importerte
oppskrifter. Den kildebelagte miljø-evidensen (Poore & Nemecek 2018, AGRIBALYSE v3.2, DeDuCE) fantes,
men lå i `apps/web/src/data/sourced-impact.ts` – utilgjengelig for pipelinen (worker).

Dette er hovedgrunnen til at ingen oppskrift kunne nærme seg publisering: uten miljøskår ingen
etikkskår, og helse-confidence er strukturelt begrenset (2 av 5 delskårer har bevistyper i dag).

## Beslutning

### 1. Delt pakke `@etisk-mat/impact`

Den kildebelagte miljø- og dyrevelferds-evidensen flyttes til en ny delt pakke `@etisk-mat/impact`
(avhenger av `@etisk-mat/domain` + `@etisk-mat/scoring`). Både web-appen og pipelinen bruker den.
`apps/web/src/data/sourced-impact.ts` re-eksporterer pakken, så alle eksisterende importer fungerer
uendret (ingen atferdsendring i web).

### 2. Miljøbevis inn i skåringssteget

`EvidenceStorePort` får en `environmentFor(ingredientId)` ved siden av `nutritionFor`. Skåringssteget
(`runScoreStep`) slår sammen ernærings- og miljøbevis per ingrediens før det kaller `recipeScoresV1`
(som plukker hver dimensjon fra samme bevis-liste). Fil-porten henter miljøbevis fra `@etisk-mat/impact`
(`pipelineEnvironmentEvidenceByIngredientId` – kun `ing-mvt-*`-ids, det korpuset pipelinen bruker).
Beleggingen er fortsatt DETERMINISTISK (strukturerte kilder, ingen KI – ADR 0057).

### 3. Bevissteget uendret (foreløpig)

Bevis-RAPPORTEN (`runGatherEvidenceStep`) holdes helse-dimensjonert i denne omgang; miljøbevis mates
inn ved skåring. En senere utvidelse kan rapportere miljødekning eksplisitt (krever et fler-dimensjons
`RecipeEvidenceGatheringResult`).

## Konsekvenser

- Importerte oppskrifter får nå MILJØ- og ETIKKskår fra reelle, kildebelagte tall – ikke bare helse.
  Målt på en ren plantebasert rett (røde linser + gulrot + rapsolje, full massedekning): helse
  96/100 @ 47 % confidence, miljø 65/100 @ 64 %, dyrevelferd `not_applicable`, etikk 79/100 @ 55 %.
  Samlet (laveste delskår) ≈ 47 %.
- Dette er forutsetningen for å kunne publisere en ekte oppskrift: med en bevisst v1-terskel (neste
  steg) krysser en godt dekket plantebasert rett gaten, mens tynt dekkede retter (lasagnen ≈ 0 pga.
  dyrevelferd uten bevis) fortsatt holdes igjen.
- Helse-confidence er fortsatt strukturelt begrenset til ~0,47–0,55 (2 av 5 delskårer dekket) – det
  forblir det bindende leddet til flere bevistyper innføres.
- Neste steg: sett en dokumentert v1-publiseringsterskel + kjør en ekte plantebasert oppskrift helt til
  `published` med tydelige «grovt estimert»-merker.
