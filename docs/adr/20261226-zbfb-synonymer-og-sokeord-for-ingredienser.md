# ADR 20261226-zbfb: Synonymer og søkeord for ingredienser

- Status: Akseptert
- Dato: 2026-12-26
- Bygger på: ADR 0177 (agent-API), ADR 0179 (pris via agentkøen), ADR 0180 (nye ingredienser og alias)
- Sak: [#638](https://github.com/peohol/etisk-mat/issues/638)

## Kontekst

Ingrediensnavnene kommer fra Matvaretabellen, mens prissøket går mot butikkenes varenavn. «Kajennepepper»
finner ikke cayennepepperen i butikkene. Agentene måtte gjette på nytt hver gang, fordi et alias bare kunne
lagres når et nytt ingrediensutkast ble avgjort. Noen av ordene som finner riktig vare, er heller ikke
synonymer: «rødvinseddik» finner en god vare for vineddik, men er ikke det samme som vineddik.

## Beslutning

1. **To slag navn, i hver sin tabell.** Et synonym er et annet navn på nøyaktig samme ingrediens og ligger i
   `ingredient_aliases`, som også brukes når ingredienser kobles sammen. Et søkeord ligger i
   `ingredient_search_terms` og brukes bare i prissøket. De er skilt i stedet for merket i samme tabell, så
   ingen kode kan bruke et søkeord som synonym ved å glemme et filter.
2. **Navn legges inn med en gjennomgått migrasjon.** Agentene får ingen ny skrivetilgang: serveren kan bare
   lese søkeordene. Om agentene skal kunne foreslå og kontrollere navn selv, er en ny fullmakt som Peder
   avgjør.
3. **Prissøket bruker navnene selv.** `price_candidates` uten `query` søker på navnet, ordet gjeldende pris
   ble funnet med, synonymene og søkeordene, og viser hvilke ord som fant hver vare. Høyst seks ord per kall,
   av hensyn til kvoten i Kassalapp. Ord det ikke ble søkt på, meldes i svaret.
4. **Søkeordet lagres med prisen** (`search_term`, valgfritt), så neste oppdatering starter med det.

## Konsekvenser

- Et galt navn rettes også med en migrasjon. Migrasjonene kjøres på nytt hver gang, så navnet fjernes i en
  senere fil, ikke for hånd i databasen.
- Når pipelinen skal kjenne igjen ingredienser på navn fra databasen (#610), skal den bruke
  `ingredient_aliases`, aldri søkeordene.
