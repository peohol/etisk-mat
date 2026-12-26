# Pris per porsjon (recipe-price@1.1.0)

Prisen er et faktatall i kroner, ikke en skår. Koden er `estimateRecipePricePerServing` i
[`packages/scoring/src/recipePrice.ts`](../../packages/scoring/src/recipePrice.ts), og regelen for spiselig
andel er `ediblePrice` i [`packages/domain/src/ediblePrice.ts`](../../packages/domain/src/ediblePrice.ts).

## Formel

    linjepris = gram i oppskriften ÷ 1000 × kr/kg ÷ spiselig andel
    kr per porsjon = summen av linjeprisene ÷ porsjoner

«Typisk spenn» regnes likt med laveste og høyeste kr/kg, hver ut fra sin egen vare. Spennet omslutter alltid
hovedtallet.

| Situasjon | Deles på spiselig andel? |
| --- | --- |
| Butikkvaren er hel og prises per kilo (linjen i g, ml, stk, ts eller ss) | Ja |
| Kiloprisen er regnet fra pris per stykk (`basis: piece`), f.eks. egg | Nei, stykkvekten er uten skall |
| Butikkvaren er renset (frossen mais, pillede reker, juice) | Nei |
| Oppskriften sier at vekten er med skall eller bein | Nei |
| Merket på varen eller spiselig andel mangler | Nei, og prisen vises med forbehold |

Eksempel: 200 g vannmelon, hel vare til 24,90 kr/kg, 46 % spiselig:
0,2 × 24,90 ÷ 0,46 = 10,83 kr.

Dekningskravet på 90 % av massen er uendret
([ADR 20261214-0rc7](../adr/20261214-0rc7-dekning-for-klima-og-pris-per-porsjon.md)).

## Versjoner

- **1.1.0 (26.12.2026):** pris per spiselig kilo
  ([ADR 20261226-v3f7](../adr/20261226-v3f7-pris-per-spiselig-kilo.md)).
- **1.0.0:** gram × kr/kg uten korreksjon. Formelen var ikke versjonert i koden.
