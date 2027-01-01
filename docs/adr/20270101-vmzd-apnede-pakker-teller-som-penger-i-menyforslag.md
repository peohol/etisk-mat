# ADR 20270101-vmzd: Åpnede pakker teller som penger i menyforslag

- Status: Vedtatt av Dev (leveranse 10 i [den tekniske planen](../plans/maltidsplanlegging-teknisk.md))
- Dato: 2027-01-01
- Bygger på: [ADR 20270101-grm3](20270101-grm3-foresla-middager-bruker-regelen-fra-mest-for-pengene.md) (forslagene bruker formelen fra
  «Mest for pengene»), [holdbarhet](../product/holdbarhet-og-oppbevaring.md) og
  [pakninger](../product/pakninger-spiselig-andel-og-svinn.md)

## Kontekst

To retter med en halv boks kokosmelk hver er bedre sammen enn hver for seg. Menymotoren kunne regne med det, men appen ga den
verken pakker eller holdbarhet, så svinn telte ikke.

## Beslutning

1. **Det som blir til overs, teller som penger.** En krone i en åpnet pakke som ikke blir brukt, trekker like mye som at middagen
   koster en krone mer, delt på dem som spiser. Det følger av prisformelen som alt er vedtatt, og er ingen ny vekt. Krona verdsettes for en vanlig middag
   (skår 65, 40 kr). En rest som fortsatt holder når perioden er over, regnes også som tapt. Svinn
   avgjør derfor mellom middager som ellers er omtrent like gode, og slår ikke ut etikk eller variasjon.
2. **Holdbarheten er en egenskap ved varen** (`keeps` i `data/quantities/ingredients.json`), med kilde og confidence. Kunnskap eier tallene.
   Kilden må være godkjent for `shelf_life`. Det planlegges etter det laveste tallet.
3. **Ukjent er ukjent.** Uten holdbarhet etter åpning (eller med confidence under 0,5), pris eller pakning regnes varen ikke med, verken som svinn
   eller som en rest som kan brukes.
4. **Det som er åpnet før perioden, er med**, når retten er laget og resten fortsatt holder. En rett som var planlagt, men ikke er laget,
   har ikke åpnet noe. Dette er en antakelse fra oppskriftene. Brukeren fører ingen beholdning.
5. **Brukeren ser det bare når det betyr noe:** «Bruker resten av kokosmelk fra tirsdag» på middagen som sparer en ny pakke.

Beregningen ligger ett sted, `usePackages` i `packages/domain`.

## Forkastet

- En egen vekt for svinn: det er et normativt valg, og kronene er alt verdsatt i formelen.
- At brukeren registrerer mengder hjemme: mer arbeid enn det sparer. Kan komme senere som et frivillig valg.

## Konsekvenser

- Ingenting endrer seg for brukeren før de første holdbarhetstallene er lagt inn
  ([#1068](https://github.com/peohol/etisk-mat/issues/1068)).
- Handlelista bruker samme beregning på tvers av handleturene:
  - En rest som dekker behovet, flyttes til «Sjekk at du har nok hjemme», siden vi ikke vet om den fortsatt finnes.
    Et kryss der lagres som «har hjemme», ikke som kjøpt, så varen blir stående og prisen holdes utenfor.
  - Holder resten ikke til neste rett, kjøpes en enhet til, og raden sier hvorfor.
  - Det ingen planlagt rett bruker i tide, står under «Blir til overs», lukket fra start. Det gjelder også det som går ut før neste rett.
  - Selges varen i ulike størrelser, eller oppgir en av rettene ikke mengden, vet vi ikke hva som er igjen. Da handles den som før.
  - Er holdbarheten usikker (confidence under 0,55), ber raden brukeren sjekke datoen. Det gjelder også i menyforslagene.
