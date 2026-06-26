# Health-formel `health@1.3.0` (kostråd-drevet matgruppe-komponent)

> **Status:** IMPLEMENTERT og **AKTIV** (`healthScoreV2`/`recipeHealthScoreV2`; vist for ingredienser
> og oppskrifter, og etikk re-baseres på den – `ethics-recipe@1.0.2`). Vedtatt av repo-eier
> 2026-06-26 (ADR 0108); bygger på forslag 08. A/B/C-tersklene er uendret fra `health@1.2.1`
> (sammensetnings­skåren bevart); matgruppe-delskåren D (10 %) er lagt til, så nevneren er nå 100.

## Hva 1.3.0 legger til

`health@1.2.1` er ren nutrient profiling (næringssammensetning). 1.3.0 legger til ÉN delkomponent –
**matgruppe-samsvar med kostrådene** – i det reserverte D-slottet (ADR 0100), med **vedtatt vekt
10 %**. Den vurderer MATVAREVALGET (hvilken kostråd-matgruppe ingrediensen tilhører), ikke
næringstallene. Sammensetnings­delene A/B/C er uendret.

- **Retning** per matgruppe er kildebelagt (Helsedirektoratets kostråd; `kostradAnchors.ts`,
  `src-helsedir-kostrad`, ADR 0077).
- **Størrelse** er en ordinal, guideline-forankret skala (rekkefølge repo-eier-bekreftet; båndverdier
  kalibrerbare og sanity-sjekkes mot Matvaretabellen-korpuset før formel-byttet). Ingen vekt fabrikkeres.
- **Ortogonal** til sammensetnings­modellen: salt og tilsatt sukker telles KUN i A/B/C, ikke her – for
  å unngå dobbelttelling.

## Matgruppe-samsvar (foreløpig ordinal skala `[1, 100]`)

Høyere = bedre kostråd-samsvar; nøytral = 50. Rekkefølgen er bekreftet av repo-eier (ADR 0108).

| Matgruppe | Verdi | Retning | Kostråd-anker (2024) |
|---|---:|---|---|
| Belgvekster | 95 | oppmuntret | Velg oftere; fremhevet proteinkilde |
| Grønnsaker, frukt og bær | 88 | oppmuntret | Minst 500 g/dag |
| Fisk og sjømat | 85 | oppmuntret | 300–450 g/uke, ≥ 200 g fet |
| Fullkorn | 82 | oppmuntret | Minst 90 g/dag |
| Nøtter og frø | 75 | oppmuntret | Moderat, daglig |
| Nøytral (hvitt kjøtt, egg, meieri, raffinert korn, olje …) | 50 | nøytral | — |
| Rødt kjøtt | 35 | begrenses | Inntil 350 g/uke |
| Bearbeidet kjøtt | 12 | begrenses (sterkest) | «Spis minst mulig» (WHO/IARC gr. 1) |

Klassifiseringen gjenbruker domenets `IngredientCategory` og tre forfininger kostrådene krever:
**fullkorn-flagg** (kun fullkorn er oppmuntret; raffinert korn er nøytralt), **kjøtttype**
(rødt/bearbeidet/hvitt) og **potet-flagg** (potet er IKKE med i «500 g frukt/grønt»-anbefalingen
til Helsedirektoratet og behandles som nøytral stivelsesvare, ikke som oppmuntret grønnsak). Mangler
en forfining, faller signalet til nøytralt med lav sikkerhet – det gjettes aldri til verste/beste utfall.

## Anker-datasett (`kostrad-anchors@1.0.0`)

De kvantitative kostråds-tallene er transkribert fra Helsedirektoratets kostråd-sider (2024-oppdaterte,
NNR 2023) med kildelenke og `retrievedAt` – deterministisk referansedata (prinsipp 9), samme mønster
som referanseverdiene i `referenceIntake.ts` (ADR 0102). De gir tallforankringen; selve skala-
omregningen er denne formelens egen, versjonerte beslutning.

## Forfiningsdata + aggregering (lagt – fortsatt ingen skårendring)

- **`foodGroupRefinements.ts`** (`kostrad-food-group-refinements@1.0.0`): kuraterte per-ingrediens-
  forfininger med provenans (potet, fullkorn vs. raffinert korn, kjøtttype). Kun ingredienser som
  TRENGER en forfining står der; resten klassifiseres trygt fra kategorien. `isExampleData` til
  kvalitetssikret; utvides ved å føye til en linje.
- **`aggregateFoodGroupAlignment`**: ren, massevektet aggregering av matgruppe-signalet over rettens
  ingredienser (prinsipp 8 – aldri naivt snitt), med dekning/confidence.

## Formel-byttet (gjort)

- Delskår D er koblet inn i `computeHealthV2` (valgfri `foodGroup`-parameter): på ingrediensnivå fra
  kategori + forfining; på oppskriftsnivå massevektet over linjene (`recipeHealthScoreV2`). D KREVER
  minst én databærende næringsdelskår (A/B/C) – matgruppe alene gir ikke helseskår (bevarer «ingen
  næringsdata»-plassholderen). Klassifiseringssikkerheten inngår i confidence.
- `versions.ts`: `health@1.3.0`, `health-recipe@1.3.0`; `ethics-recipe@1.0.2` patch-bumpet (etikk
  komponerer `health.value`, så etikkverdien endres – samme inndata-avhengighet som ADR 0101).
- Web re-beregner live, så ingen datamigrasjon; lagrede pipeline-skårer re-skåres via
  oppdateringsagenten (ADR 0068).

### Effekt (eksempler, per 100 g)

| Vare | Helse før (kun næring) | Helse etter | Δ | Matgruppe D |
|---|---:|---:|---:|---:|
| Linser (kokt) | 96,2 | 96,1 | −0,1 | 95 |
| Brokkoli | 87,9 | 87,9 | ±0 | 88 |
| Laks (fet fisk) | 48,9 | 54,5 | **+5,6** | 85 |
| Loff (hvitt brød) | 67,1 | 65,4 | −1,7 | 50 |
| Bulgur (fullkorn) | 90,9 | 90,0 | −0,9 | 82 |
| Potet | 56,3 | 55,3 | −1,0 | 50 |

Hele planteråvarer endres knapt (matgruppe bekrefter næringsskåren); fet fisk får et fortjent løft
(kostrådene fremmer fisk tross fettinnhold); raffinert korn/potet trekkes svakt mot nøytralt. 10 %-
vekten holder bevegelsene moderate.

## Gjenstår (kan finkalibreres senere)

- Båndverdiene kan sanity-sjekkes/finkalibreres mot et større korpus og føres inn i kalibrerings-
  provenansen (ADR 0109).
- Forfiningsdataene (fullkorn-/kjøtttype-/potet-flagg) utvides etter hvert som flere ingredienser
  kommer inn; per i dag dekker de korpuset, `isExampleData` til kvalitetssikret.
- Matgruppe-bidraget vises allerede i skår-forklaringen (delskår-faktoren «Kostråd-samsvar
  (matgruppe)»); en egen visuell fremheving på ingrediens-/oppskriftssiden kan komme senere.

## Forbehold

Fortsatt heuristisk nærings-/kostholdsmodell – ikke en validert medisinsk helsevurdering. Matgruppe-
signalet er et tillegg, ikke en overstyring av sammensetnings­modellen (en sterkt bearbeidet
plantebasert vare er ikke automatisk «sunn»).
