# ADR 20270101-ws1v: Hele måltider: tilbehør teller når måltider sammenlignes, og agentene velger det

- Status: Akseptert (repo-eier svarte ja på de tre valgene i PR #1039 med presiseringer, 01.01.2027 kl. 17:27 UTC)
- Dato: 2027-01-01
- Bygger på: [ADR 20270101-h4x4](20270101-h4x4-standardporsjoner-ved-siden-av-kildens-antall.md) og
  [reglene for hele måltider](../plans/hele-maltider.md)

## Kontekst

12 av 20 middager på nettstedet trenger noe ved siden av, enten for å være en middag eller for å få nok grønnsaker. Etter ADR h4x4
punkt 7 teller «Passer med …» bare i porsjonskontrollen. Da sammenlignes en kyllingrett uten ris med en annen der risen er en linje,
og dyrevelferden skiller 14 poeng uten at dyrene har hatt det ulikt.

## Beslutning

1. **Hele måltider sammenlignes med tilbehøret.** Næring, pris, klima og alle skårer regnes av retten og tilbehøret sammen, med
   uendrede formler, også i «Mest for pengene». Dette utfyller h4x4 punkt 7: «Passer med …» teller fortsatt ikke i oppskriftens egne
   skårer, og oppskriftsvisningen er som før.
2. **Rangeringen bruker standardtilbehøret.** Brukerens eget måltid bruker det som faktisk er valgt, og regnes på nytt ved bytte.
3. **Nødvendig og anbefalt holdes fra hverandre.** Noe er nødvendig når retten ikke kan serveres alene som middag. Grønnsaker og
   plantebasert protein er anbefalinger av hensyn til næring. De er med som standard, og kan fjernes eller byttes.
4. **Flere godkjente alternativer per rett, og høyst ett standardvalg per del av måltidet.** Menymotoren kan senere bruke
   alternativene til variasjon og mindre svinn.
5. **Agentene har fast fullmakt til å velge tilbehør** etter de vedtatte reglene. Én foreslår, og en annen kontrollerer. Fullmakten
   gjelder ikke endring av reglene eller skåringsformlene.
6. **Valget bygger på** matkvalitet, matkultur, hva retten mangler av næring, variasjon, svinn, pris og arbeid. Ingen grønnsak skal bli
   standard overalt. Det velges aldri for å få bedre skår.
7. **Mengdegrensene er veiledende** (90 kcal mettende, 10 % av energien fra protein, 75 g grønnsaker) til de er prøvd på nye oppskrifter.
   En middag kan være hel uten en egen stivelsesrik del når den ellers metter nok og er godt satt sammen.

## Konsekvenser

- Samme rett kan ha én skår i oppskriften og en annen i et måltid. Måltidet må derfor merkes med hva som er med.
- Mer ris gir høyere dyrevelferdsskår, fordi skåren måler andel. Derfor brukes faste mengder i rangeringen. Om skårene bør måle mengde,
  vurderes i [#1050](https://github.com/peohol/etisk-mat/issues/1050) og holder ikke måltidene tilbake.
- Dev utvider `servedWith` med formål og alternativer, og tar tilbehøret med i rangering, kalender og handleliste. Kunnskap legger
  inn tilbehøret når feltet er klart.
- Et tilbehør kan bare regnes med når det er én bestemt ingrediens med næring, pris og klima.
- Tre hele måltider er [regnet for hånd](../scoring/fasit/hele-maltider/README.md) og testes mot appen.
