# Massen til en oppskriftslinje (recipe-mass@1.9.0)

Massen er et faktatall i gram, ikke en skår. 1.9.0 regner ikke med kokevann som helles av
([ADR 20261228-7bss](../adr/20261228-7bss-vekt-oppgitt-med-bein-regnes-om-til-det-som-spises.md), tillegg om kokevann).
Resten er uendret fra [1.8.0](recipe-mass-1.8.0.md). Regelen er `withCookingWaterFromSteps` i
[`packages/domain/src/cookingWater.ts`](../../packages/domain/src/cookingWater.ts).

## Regelen

Gjelder linjer med en oppgitt mengde vann. Koden leser kildens steg og våre egne:

| Stegene sier | Vekt |
|---|---|
| vannet helles av etter kokingen, eller maten renner av rett etterpå | 0 g |
| ingenting om at vannet helles av (suppe, gryte, ris som trekker til seg vannet) | som oppgitt |
| uklart: avrenningen kan gjelde vannet, men teksten sier det ikke rett ut, noe av væsken brukes, eller kilden og våre steg er uenige | ukjent til det er avgjort |

Vannet vises fortsatt i ingredienslisten med mengde. Vann til skylling, bløtlegging, avkjøling og tining er ikke
mengden på linjen.

## Eksempel, regnet for hånd

    250 g tørre linser kokt i 948 ml vann som helles av: 250 g (før 250 + 948 = 1198 g)
    20 g protein per 100 g linser: 50 g protein i begge tilfeller, men 20 g per 100 g rett i stedet for 4,2 g

## Usikkerhet

Vannet som trekker inn i linser, ris og pasta, regnes ikke med. Tallene gjelder den tørre varen, som ellers i appen, så
vekten per 100 g gjelder råvarene og ikke den ferdige maten. Salt i vannet som helles av, regnes fortsatt med. Ordlyden
tolkes med en ordliste, og bare linjer med vann leses, ikke kraft.

## Versjoner

- **1.9.0 (2.1.2027):** kokevann som helles av, regnes ikke med.
- Tidligere versjoner: se [1.8.0](recipe-mass-1.8.0.md#versjoner).
