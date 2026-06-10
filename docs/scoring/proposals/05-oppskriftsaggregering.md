# Forslag: Oppskriftsaggregering `*-recipe@1.0.0`

> **Status:** FORSLAG – venter på godkjenning fra repo-eier. I dag finnes en massevektet
> helseaggregering (`health-recipe@0.2.1`) og faktabaserte per-porsjon-aggregeringer for næring/miljø/pris.

## Hovedprinsipp

**Verken rent massedrevet eller rent kaloridrevet vekting er riktig som generelt prinsipp.** Hver
dimensjon beregnes fra **underliggende absolutte data**, ikke fra ferdige ingrediensskårer:

| Dimensjon | Aggregeringsgrunnlag | Begrunnelse |
| --- | --- | --- |
| Næring og helse | Summer næringsstoffer/energi/natrium/fiber over alle ingredienser, korriger for spiselig andel og evt. tilberedning, skår derfra | Helse henger på faktisk inntak, ikke på snitt av kortskårer |
| Miljø | Summer **absolutte belastninger per brukt mengde** (masse/edibel mengde) | LCA-belastning henger på produsert masse, ikke energiverdi |
| Dyrevelferd | Summer absolutte belastninger per brukt mengde av animalske ingredienser | Som miljø |
| Hedonisme | Vurderes på oppskriftsnivå ut fra komposisjon | Ikke meningsfullt massevektet |

Konsekvens: en krydderurt kan ha minimal betydning for klima, men stor betydning for opplevd kvalitet.
Det er ikke et problem – ulike dimensjoner *skal* beregnes ulikt.

## Eksempel (miljø)

`miljøbelastning(rett) = Σ_ingrediens (belastning_per_kg × edibel_masse_kg)`, deretter normalisert til
`[1, 100]` per porsjon. Krever masselaget som allerede finnes (`resolveRecipeIngredientMasses`,
`densityGramPerMl` for `ml`→`g`).

## Åpne spørsmål til repo-eier

1. **Godkjenner du den dimensjonsspesifikke aggregeringen** (helse fra næringssum; miljø/velferd
   massevektet; hedonisme komposisjonsbasert)?
2. **Tilberedningskorreksjon for helse** (f.eks. vannavgang, fettopptak): ta med i v1, eller utsette?
3. **Normalisering per porsjon vs. per 100 g** som publisert oppskriftsskår – hvilken er
   hovedvisningen?
4. **Manglende data:** når en ingrediens mangler miljø-/velferdsdata, skal retten få lavere confidence
   (og evt. holdes tilbake), slik masselaget allerede signaliserer `missing_*`?

## Hva implementering krever (etter godkjenning)

- ADR + `*-recipe@1.0.0`-versjoner i `versions.ts` per dimensjon.
- Bygger på eksisterende masselag og faktaaggregeringer; utvides per dimensjon når delskårene er klare.
