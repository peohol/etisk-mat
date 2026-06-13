# ADR 0063: Forklaringssteget i oppskriftspipelinen

- Status: Akseptert
- Dato: 2026-06-13
- Relatert: ADR 0052 (pipelinen, steg 12), ADR 0031 (forklaringsgenerering), ADR 0061 (skåring),
  ADR 0022 (publiseringsgaten krever begge forklaringene)

## Kontekst

Etter skåring (ADR 0061) står kandidaten i `scored`. Publiseringsgaten (`evaluatePublication`,
ADR 0022) krever BÅDE en kort (klart språk) og en teknisk forklaring før noe kan publiseres.
Forklarings-workflowen `generateExplanation` (ADR 0031) finnes; dette steget kobler den inn i
pipelinen (`scored → explained`).

## Beslutning

### 1. KI-steg via fil-håndtrykket

I motsetning til bevis/skåring (deterministisk kode) er forklaring et språk-/formidlingssteg, så det
kjøres som de andre KI-stegene (ekstraksjon/standardisering/kanonisering): CLI-en skriver
`explain.prompt.md`, Routinen svarer med KUN JSON i `explain.response.json`, og `submit --step
explain` mater svaret gjennom `generateExplanation` via ekko-`ModelClient` – samme validering, låser
og `ProvenanceRun` (`explanation_generation`) som med en direkte API-klient.

### 2. Deterministisk vurderingsgrunnlag som input

Prompten bygges fra rettens skårer (lagret i skåringssteget): `recipeSubjectDescription` (tittel +
porsjoner) og `recipeAssessmentSummary` (per dimensjon: verdi, confidence, delskår-faktorer og
forbehold). Agenten skal KUN formidle dette grunnlaget – ingen nye vurderinger, ingen nye kilder,
ingen endrede tall (håndhevet av prompten; `subjectType` låst til `recipe` på validering). Slik
arver forklaringen ærlig den lave confidence-en og «grovt estimert»-forbeholdene fra skåringen.

### 3. Lagring

Forklaringen (kort + teknisk + caveats) lagres i `data/pipeline/explanations/<kandidat>.json`.
Prompten skrives ved skåre-suksess og regenereres ved første `explain`-submit hvis svar-filen mangler
(samme robusthet som kanonisering – dekker kandidater som ble `scored` før steget fantes).

## Konsekvenser

- Lasagne-kandidaten er nå `explained`: en kort og en teknisk forklaring som er ærlig om at
  helseskåren er et grovt anslag (lav confidence, 10/21 linjer med masse, 2/5 delskårer dekket) og
  at dyrevelferd/miljø/etikk ikke er vurdert. Begge forklaringene som publiseringsgaten krever
  finnes dermed.
- Neste steg i vurderingshalvdelen: utstyr (`explained → equipped`, guided-step-generation),
  deretter skeptiker + publiseringsgate (`equipped → reviewed → published/needs_review`).
