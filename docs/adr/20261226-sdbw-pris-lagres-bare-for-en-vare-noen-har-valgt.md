# ADR 20261226-sdbw: Pris lagres bare for en vare noen har valgt

- Status: Akseptert
- Dato: 2026-12-26
- Reviderer: ADR 0090 og ADR 0165 (automatisk pris fra navnesøk). Erstatter ADR 0162.
- Bygger på: ADR 0177/0179 (agenter velger vare, koden regner), ADR 0074 (ærlige hull),
  [#636](https://github.com/peohol/etisk-mat/issues/636)

## Kontekst

`acquire-gaps` priset nye ingredienser automatisk. Uten kuratert vare søkte koden på ingrediensnavnet
og tok laveste kr/kg blant treffene. Ingen kontrollerte at varen var ingrediensen. Tomat ville fått
prisen på barnemat, sukker prisen på gelé uten sukker, og spisskummen fikk faktisk prisen på papadam.
Ingrediensen så da ut til å ha pris, så feilen ble aldri et synlig hull.

ADR 0162 prøvde å luke feilene med ordlister. Om en vare er ingrediensen, kan ikke avgjøres av varenavnet
med en ordregel, så hver ny ingrediens kunne feile på en ny måte.

## Beslutning

1. **Bare en valgt vare gir lagret pris.** Valget er enten en pinnet strekkode i
   `KASSALAPP_INGREDIENT_MAP`, en strekkode oppgitt til enkeltskriptet, eller en agents valg gjennom
   `fill_gap`/`update_price` med uavhengig kontroll.
2. **Uten kuratert vare står prisen som hull** (`no_curated_product`). Hullet vises i `list_gaps`, og en
   agent fyller det med `price_candidates` og `fill_gap`.
3. **Ingen erstatningsvare.** Finnes ikke den pinnede strekkoden lenger, søker koden ikke etter en annen
   vare med lignende navn. Det gjelder også batch-skriptet.
4. Ordlistene for navnesøket er fjernet. `KASSALAPP_NONREPRESENTATIVE_MARKERS` består som flagg på
   kandidatene og som filter for «typisk spenn» i batch-skriptet.

## Konsekvenser

- Nye ingredienser kommer uten pris fra fil-pipelinen, og agentkøen får flere prishull. Det er tilsiktet:
  et synlig hull kan fylles riktig, en feil pris forblir skjult.
- Prisrader som alt ligger i snapshotet fra navnesøk, endres ikke her. De står i #636 for kontroll.
