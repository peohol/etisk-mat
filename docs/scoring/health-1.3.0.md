# Health-formel `health@1.3.0` (kostråd-drevet matgruppe-komponent)

> **Status:** UNDER ARBEID. **Foundation lagt** (dette steget): kildebelagt kostråd-anker-datasett +
> matgruppe-klassifisering + ren samsvars-beregning, med tester. **Ennå IKKE aktiv** – selve
> formel-byttet (helse-skåren begynner å bruke komponenten) og re-skåringen er et eget, neste steg.
> Ingen publisert skår er endret av foundation-steget. Vedtatt av repo-eier 2026-06-26 (ADR 0108);
> bygger på forslag 08.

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

## Gjenstår (neste steg – formel-byttet)

1. **Kalibrering:** sanity-sjekk båndverdiene mot korpuset; før dem inn i kalibrerings-provenansen
   (ADR 0109).
2. **Formel-bytte:** `health@1.3.0` + `health-recipe@1.3.0` i `versions.ts`; delskår D koblet inn i
   `computeHealthV2`/`recipeHealthScoreV2` (ingrediens-kategori + forfining → samsvar, massevektet på
   oppskriftsnivå); confidence/caveats; re-skåring (ADR 0068). **Her endres publiserte skår.**
3. **Visning:** matgruppe-bidraget forklart per ingrediens/oppskrift; kostråd-kilden på `/kilder`.

## Forbehold

Fortsatt heuristisk nærings-/kostholdsmodell – ikke en validert medisinsk helsevurdering. Matgruppe-
signalet er et tillegg, ikke en overstyring av sammensetnings­modellen (en sterkt bearbeidet
plantebasert vare er ikke automatisk «sunn»).
