# Forslag: Oppskriftsaggregering `*-recipe@1.0.0`

> **Status:** GODKJENT (repo-eier, med svar på alle åpne spørsmål) og IMPLEMENTERT. Se
> spesifikasjonen i `../recipe-aggregation-1.0.0.md` og ADR 0037. Vedtatt: dimensjonsspesifikk
> aggregering (ja), rå råvarer + tilberedningsforbehold (korreksjon senere), publisert grunnlag
> **per 100 g** (porsjon er forfatterdefinert), og ingen retter holdes tilbake pga. manglende data
> (manglende data signaliseres, retten vises). Beholdes som begrunnelse/historikk.

## Hovedprinsipp

**Verken rent massedrevet eller rent kaloridrevet vekting er riktig som generelt prinsipp.** Hver
dimensjon beregnes fra **underliggende absolutte data**, ikke fra ferdige ingrediensskårer:

| Dimensjon | Aggregeringsgrunnlag | Begrunnelse |
| --- | --- | --- |
| Næring og helse | Summer næringsstoffer/energi/natrium/fiber over alle ingredienser, korriger for spiselig andel og evt. tilberedning, skår derfra | Helse henger på faktisk inntak, ikke på snitt av kortskårer |
| Miljø | Summer **absolutte belastninger per brukt mengde** (masse/edibel mengde) | LCA-belastning henger på produsert masse, ikke energiverdi |
| Dyrevelferd | Summer absolutte belastninger per brukt mengde av animalske ingredienser | Som miljø |

(Hedonisme er fjernet som dimensjon, ADR 0036 – smak dekkes av brukervurderinger.)
Ulike dimensjoner *skal* beregnes ulikt – det er et poeng, ikke et problem.

## Eksempel (miljø)

`miljøbelastning(rett) = Σ_ingrediens (belastning_per_kg × edibel_masse_kg)`, deretter normalisert til
`[1, 100]` per porsjon. Krever masselaget som allerede finnes (`resolveRecipeIngredientMasses`,
`densityGramPerMl` for `ml`→`g`).

## Åpne spørsmål til repo-eier

1. **Godkjenner du den dimensjonsspesifikke aggregeringen** (helse fra næringssum; miljø/velferd
   massevektet)?
2. **Tilberedningskorreksjon for helse** (f.eks. vannavgang, fettopptak): ta med i v1, eller utsette?
3. **Normalisering per porsjon vs. per 100 g** som publisert oppskriftsskår – hvilken er
   hovedvisningen?
4. **Manglende data:** når en ingrediens mangler miljø-/velferdsdata, skal retten få lavere confidence
   (og evt. holdes tilbake), slik masselaget allerede signaliserer `missing_*`?

## Hva implementering krever (etter godkjenning)

- ADR + `*-recipe@1.0.0`-versjoner i `versions.ts` per dimensjon.
- Bygger på eksisterende masselag og faktaaggregeringer; utvides per dimensjon når delskårene er klare.
