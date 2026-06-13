# ADR 0065: Review-steget (skeptiker + publiseringsgate) i oppskriftspipelinen

- Status: Akseptert
- Dato: 2026-06-13
- Relatert: ADR 0052 (pipelinen, steg 14), ADR 0030 (skeptiker-agenten), ADR 0022 (publiseringsgaten),
  ADR 0061 (skåring), ADR 0063 (forklaring)

## Kontekst

Etter utstyr (ADR 0064) står kandidaten i `equipped`. Det siste steget i vurderingshalvdelen avgjør
om retten kan publiseres: `equipped → reviewed`, deretter `reviewed → published` eller
`reviewed → needs_review`. Byggeklossene fantes fra før – skeptiker-workflowen `runSkepticReview`
(ADR 0030) og den deterministiske publiseringsgaten `evaluatePublication` (ADR 0022) – men de var
ikke koblet inn i pipelinen.

## Beslutning

### 1. To deler: KI-skeptiker + deterministisk gate

Steget kombinerer to ting med ulik natur:

- **Skeptiker (KI-steg, fil-håndtrykk):** en bevisst motpart angriper evidenspakken og leter etter
  svakheter (kildevalg, oversettelse, enhetskonvertering, overtolkning, skjult usikkerhet …) og kan
  sette publiseringsblokkere. Kjøres som de andre KI-stegene: CLI-en skriver `review.prompt.md`,
  Routinen svarer med KUN JSON i `review.response.json`, og `submit --step review` mater svaret
  gjennom `runSkepticReview` (run-type `evidence_review`, validert mot `SkepticReview`).
- **Publiseringsgate (deterministisk kode):** `evaluatePublication` avgjør FORUTSIGBART om retten kan
  publiseres – krever kilde, ikke-eksempeldata, samlet confidence over terskel
  (`MIN_PUBLISH_CONFIDENCE` = 0.6), begge forklaringene, og ingen åpne røde flagg fra skeptikeren.
  Gaten er KODE, ikke KI (ADR 0022/0052 steg 10), så selve publiseringsbeslutningen er reproduserbar
  og kan forklares.

Skeptikeren *informerer* gaten (status + antall publiseringsblokkere), men gaten har siste ord.

### 2. Samlet confidence = svakeste ledd

Rettens samlede confidence til gaten er den LAVESTE delskår-confidence-en (`recipeOverallConfidence`).
Mangler skårer helt, er den 0. Bevisst konservativt: en rett skal ikke auto-publiseres på et tynt
eller ufullstendig vurderingsgrunnlag.

### 3. Utfall: published eller needs_review – aldri auto-forkasting

Kandidaten avanseres ALLTID til `reviewed` (gjennomgangen er gjort). Slipper gaten retten gjennom,
påføres skårene oppskriften, `status` settes til `published`, og kandidaten går `reviewed →
published`. Ellers går den `reviewed → needs_review` for manuell oppfølging.

Steget forkaster ALDRI automatisk (`reviewed → rejected` brukes ikke her). En skeptiker-«fail» betyr
som regel «trenger bedre kilder / mer dekning», ikke at selve retten er ugyldig – i motsetning til
etikk-gaten (ADR 0061) og dedup, som er klare avvisningsgrunner. Auto-arkivering av en reell oppskrift
på et review-funn ville vært for aggressivt. `needs_review` lar et menneske (admin-køen, ADR 0059)
ta avgjørelsen.

### 4. Lagring

Skeptiker-resultatet + publiseringsbeslutningen lagres i `data/pipeline/reviews/<kandidat>.json`.
`review.prompt.md` skrives ved utstyrs-suksess og (re)genereres ved første review-submit hvis svar-filen
mangler (samme robusthet som de øvrige KI-stegene).

## Konsekvenser

- Lasagne-kandidaten er nå `needs_review`: publiseringsgaten holdt den tilbake fordi den samlede
  confidence-en er langt under 0.6 (kun helse er skåret, lav massedekning, miljø/dyrevelferd/etikk ikke
  vurdert) – nøyaktig det ærlige utfallet for et grovt anslag. Skeptiker-gjennomgangen og beslutningen
  ligger i review-artefakten.
- **Vurderingshalvdelen er nå komplett:** en oppskriftskandidat kan gå hele veien fra rå kilde til
  enten en publiserbar, kildebelagt vurdering eller en begrunnet stopp for manuell vurdering – uten
  manuelle filredigeringer. En rett publiseres bare når den fortjener det.
- Neste naturlige arbeid ligger utenfor selve den lineære pipelinen: Supabase-admin byggekloss 2
  (review-kø-UI med server-actions, ADR 0059/0062) for å håndtere `needs_review`-kandidater, og
  oppdateringsagenten (`published → evidence_gathered`).
