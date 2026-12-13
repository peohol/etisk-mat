# Uavhengig fasit for hele oppskrifter

Fasitfilene her er regnet ut for hånd fra kildetallene, uten å lese appens resultat (AGENTS.md,
«Uavhengig fasit»; issue #603, fasitverdier fra Kunnskap i #602). Testen
`apps/web/src/lib/recipe-fasit.test.ts` kjører appens vanlige oppskriftsberegning på hver fil og
feiler med linje, fasitverdi, appens verdi og fasitens utregning når noe avviker mer enn toleransen.
CI kjører testen når fasiten, beregningen, mengdedata, priser eller oppskriftene endres.

## Status

| Oppskrift      | Gram per linje   | Næring, klima og pris per porsjon |
| -------------- | ---------------- | --------------------------------- |
| Tzatziki       | Dev (13.12.2026) | venter på Kunnskap (#602)         |
| Falafel        | Dev (13.12.2026) | venter på Kunnskap (#602)         |
| Rød linsesuppe | Dev (13.12.2026) | venter på Kunnskap (#602)         |

## Format

Én JSON-fil per oppskrift, `<slug>.json`, validert mot `RecipeFasit` i
`packages/domain/src/recipeFasit.ts`.

- `recipeSlug`, `preparedBy` (hvem og når), `sources` (kilder og versjoner), `servings`.
- `tolerance`: standardtoleranse, f.eks. `{ "relative": 0.01 }` (1 %). En verdi godtas når
  |app − fasit| ≤ største av relativ × fasit og `absolute`. Hver verdi kan ha egen `tolerance`.
- `lines`: én per oppskriftslinje, i samme rekkefølge som oppskriften.
  - `line`: linjen slik den sto da fasiten ble regnet ut (samme felt som i `data/pipeline/recipes/`).
    Testen regner på akkurat disse linjene, så fasiten gjelder fortsatt om oppskriften senere endres.
  - `grams`: linjens masse.
  - `values` (valgfritt): linjens bidrag til hele oppskriften (ikke per porsjon).
- `perServing` (valgfritt): tall per porsjon.
- `completeness` (valgfritt): `nutrition`, `environment`, `price` er `true` når alle linjer har data,
  `false` når tallet er en delsum (appen viser da et forbehold).
- `notes` (valgfritt): avvik, begrensninger og åpne spørsmål.

En forventet verdi er enten et tall med kilde og utregning:

```json
{
  "value": 1.8,
  "source": "Matvaretabellen 06.120 «Dill, rå»: 1 dl = 12 g",
  "calculation": "1 ss = 15 ml; 15 ml × 12 g ÷ 100 ml = 1,8 g"
}
```

eller «mangler» (appen skal ikke vise et tall, og aldri 0):

```json
{ "missing": true, "reason": "ingen kildebelagt stk-vekt" }
```

Nøkler i `values` og `perServing` er de samme enhetene som bevisene bruker: `kcal`, `g_protein`,
`g_fat`, `g_saturated_fat`, `g_carbohydrate`, `g_sugar`, `g_fiber`, `g_salt`, mikronæring som
`mg_iron`, miljø som `kg_co2e` og `m2_land`, og pris `nok`, `nok_low`, `nok_high` (kroner). Kr per
porsjon vises avrundet til 0,1 kr, så pristall per porsjon godtas alltid innenfor ±0,05 kr.

## Regler for fasiten

- Bruk kildene appen bruker i repoet (de committede snapshotene), ikke databaseverdier som bare
  finnes i drift. Oppgi fil, kode/rad og hentedato i `sources` eller i verdiens `source`.
- Følg de avgjorte reglene: 1 ts = 5 ml og 1 ss = 15 ml; tetthet fra dl-mål, ellers FAO-alias,
  ellers skjemål (ADR 0126); stk bruker hel-vare-vekt, delenheter som fedd egen vekt (ADR 0099/0123);
  datalån (ADR 0130); stk uten kildebelagt vekt gir ingen masse (ADR 0029).
- Næring per porsjon: sum over linjene av gram ÷ 100 × verdi per 100 g, delt på porsjoner. Linjer
  uten masse eller uten verdi bidrar ikke; da er tallet en delsum (`completeness`).
- Lever fasiten i en PR. Feiler testen fordi appen regner feil, beskriv avviket i PR-en og i et
  Issue til Dev (`ansvar:dev`); Dev retter appen før fasiten merges. Var fasiten feil, rett fila og
  forklar i `notes`.
