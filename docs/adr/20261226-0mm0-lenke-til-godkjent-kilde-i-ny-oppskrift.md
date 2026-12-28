# ADR 20261226-0mm0: Lenke til godkjent kilde i Ny oppskrift

- Status: Akseptert
- Dato: 2026-12-26
- Bygger på: ADR 0051 (crawling-policy), 0086/0087 (Wikibooks Cookbook-crawleren), 0116 (intaket) og
  0188 (oppfølging i agentkøen)

## Kontekst

«Ny oppskrift» tok bare inn egne bidrag. En lenke til en ekstern side ble lagret, men aldri tatt inn, og
oppfølgingsoppgaven endte blokkert, også når siden lå i Wikibooks Cookbook, som er godkjent for
oppskrifter. Eneste vei for en ny Wikibooks-side var å endre frølista i koden.

## Beslutning

1. En innsending med lenke til en side i en kilde som er godkjent for oppskrifter, tas inn under **kildens
   egen id** og kanoniske adresse. I dag er det bare Wikibooks Cookbook (`src-wikibooks-cookbook`).
2. **Innholdet hentes alltid av crawleren** (robots.txt, identifiserende User-Agent, pause mellom sider).
   Tekst som er limt inn ved siden av lenken, brukes ikke, så kildeangivelsen alltid stemmer.
3. Regelen ligger ett sted, `submissionRoute` i `@etisk-mat/recipe-crawler`, og brukes av skjemaet,
   intaket og agent-API-et. Andre eksterne lenker avvises i skjemaet med en forklaring og tas aldri inn.
4. En lenke som går videre til en side utenfor kokeboka, tas ikke inn. Høyst ti lenkede sider hentes per
   kjøring; resten tas i neste.
5. Kandidaten bærer `submissionId`, så oppfølgingen finner den uansett kildeadresse. Lenker noen til en
   side vi alt har, følger innsendingen den eksisterende kandidaten.

## Konsekvenser

- En person kan velge en oppskrift uten kodeendring. Utvalget er fortsatt håndplukket, side for side, og
  kildepolicyen og kilderegisteret er uendret.
- Agenter hadde ingen handling for å sende inn oppskrifter. Repo-eier ga fullmakten 28.12.2026, for bestilte
  oppskrifter ([ADR 20261228-mpzw](20261228-mpzw-agenter-sender-inn-oppskriftslenker-repo-eier-har-bestilt.md)).
