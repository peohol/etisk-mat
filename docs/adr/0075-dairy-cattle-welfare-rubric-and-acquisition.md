# ADR 0075: Melkeku-velferdsrubrikk + dyrevelferds-innhenting i pipelinen

- Status: Akseptert
- Dato: 2026-06-14
- Relatert: ADR 0034 (welfare@1.0.0), ADR 0038 (fiskerubrikk), ADR 0041 (verpehøne-rubrikk),
  ADR 0069 (delt impact-bevis + miljø inn i pipeline-skåringen), ADR 0073/0074 (innhentingsagenter)

## Kontekst

Etter ernærings- (ADR 0073) og miljø-innhentingen (ADR 0074) var dyrevelferd den tredje pilaren i
datainnhentingsvisjonen. Status før denne ADR-en:

- De ENESTE animalske ingrediensene i Matvaretabellen-korpuset er fire **meieri**-varer (melk, smør,
  parmesan, gulost) – ingen hadde velferdsdata.
- Det fantes velferdsrubrikker for oppdrettsfisk (ADR 0038) og verpehøns (ADR 0041), men **ingen for
  storfe/melkeku**. ADR 0041 forutså dette: «Storfe/gris/slaktekylling får egne rubrikker når slike
  ingredienser legges inn.»
- Pipelinens skåringssteg slo bare sammen ernærings- og miljøbevis (ADR 0069) – **velferd var ikke
  koblet inn**, så animalske ingredienser fikk ingen velferdsskår i pipelinen.

Animalia «Kjøttets tilstand» er allerede en GODKJENT velferdskilde som dekker storfe – så dette kan
gjøres uten ny kildebeslutning.

## Beslutning

### 1. Melkeku-velferdsrubrikk `welfare-rubric-cattle@0.1.0`

`mapDairyCattleWelfareRubric` avbilder norske, kildebelagte velferdsfakta til de fem `wq_*`-delskårene
– samme mønster som verpehøne-rubrikken (kvalitativt forankret; ingen ren dødelighetsanker). Anker:
løsdriftskrav (båsfjøs fases ut innen 2034), beite-/mosjonskrav, dyrevelferdsprogram for storfe, og
svært god norsk dyrehelse/lavt legemiddelforbruk. Verdiene er KONSERVATIVE sjablonger som kalibreres i
review uten å endre `welfare@1.0.0`. **Forbehold:** tidlig ku-/kalv-separasjon er en kjent
melkebruksvelferd-bekymring som `wq_*` bare delvis fanger (trekker `wq_behaviour` ned); resten hører
til etikk-/forbeholdslaget (som hannkyllingdestruksjon for verpehøns). Lav confidence (0,3).

### 2. Velferdsbevis for meieri-ingrediensene + innhentingsagent

`@etisk-mat/impact` bygger nå `wq_*`-velferdsbevis for de fire meieri-ingrediensene via rubrikken
(kilde: `src-animalia-kjottets-tilstand`). Mappingen er kuratert (`CATTLE_WELFARE_SELECTION`) +
auto-hentet (`acquired-welfare-selection.json`), og en CLI gjør det operabelt:

```
pnpm --filter @etisk-mat/impact acquire-welfare -- --ingredient ing-mvt-X [--species dairy_cattle] [--dry-run]
```

Velferd er rubrikk-drevet (ikke et datasett), så «innhentingen» er å knytte en animalsk ingrediens til
riktig arts-rubrikk. Bare melkeku støttes nå; fisk/verpehøns har egne rubrikker.

### 3. Velferd inn i pipelinens skåringssteg

`EvidenceStorePort` får `welfareFor`, og `runScoreStep` slår nå sammen ernærings- + miljø- +
velferdsbevis (samme mønster som miljø i ADR 0069). `recipeScoresV1` aggregerer allerede velferd
massevektet over de animalske ingrediensene, så retter med meieri får nå en reell velferdsskår.

## Konsekvenser

- De norske meieri-ingrediensene (melk, smør, gulost) får en kildebelagt velferdsskår; retter som
  bruker dem (f.eks. lasagne) får nå en velferds-dimensjon i pipelinen.
- **Konservativ driftsform (Codex P2):** generisk meieri bruker driftsform `"mixed"`, ikke full
  løsdrift – båsfjøs fases fortsatt ut (innen 2034), så `wq_environment` overdrives ikke.
- **Parmesan utelatt (Codex P2):** `ing-mvt-parmesan` er Parmigiano Reggiano (italiensk); norske
  velferdsfakta (Animalia/regelverk) gjelder ikke, så den får ikke melkeku-velferd – heller hull enn
  feil provenans. Provenansen er dessuten parameterisert per dyreslag (verpehøns vs. storfe-kapittel).
- Verdiene er foreløpige/konservative med lav confidence – tydelig merket og kalibrerbare i review,
  som de andre 0.1.0-rubrikkene. Endringer bumper rubrikkversjonen.
- Kalv-separasjon er notert som et etikklag-forhold rubrikken bare delvis fanger.
- Autonomt: ingen ny kilde (Animalia var allerede godkjent for `animal_welfare`).
- Gjenstår: rubrikker for gris/slaktekylling (når slike ingredienser legges inn); kvantitative ankre
  (utover kvalitative norske fakta); re-skåring av publiserte oppskrifter ved økt dekning.
