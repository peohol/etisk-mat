# ADR 20261228-mpzw: Agenter sender inn oppskriftslenker repo-eier har bestilt

- Status: Akseptert (repo-eier svarte «Ja, gi fullmakten» på kort i Dev 28.12.2026)
- Dato: 2026-12-28
- Bygger på: ADR 20261226-0mm0 (lenke til godkjent kilde), 0188 (oppfølging i agentkøen), 0177 (agent-API) og
  0051 (crawling-policy)

## Kontekst

Repo-eier bestilte fire middager, og Kunnskap fant kildesidene. Agentene kunne ikke sende dem inn (ADR
20261226-0mm0), så repo-eier måtte ha limt inn lenkene selv.

## Beslutning

1. Koordinatorrollen får handlingen `submit_recipe_links`. Fullmakten gjelder **bare lenker til kilder som er
   godkjent for oppskrifter, og bare oppskrifter repo-eier har bestilt**.
2. Koden håndhever kilden med samme regel som skjemaet (`submissionRoute`). Er én lenke til noe annet, sendes
   ingen inn. Handlingen tar ikke imot oppskriftstekst: innholdet hentes av crawleren.
3. Koden kan ikke avgjøre om noe er bestilt. Handlingen krever derfor id-en til repo-eiers melding eller kort, og
   lagrer den på innsendingen og i hendelsesloggen, så bestillingen kan etterprøves. Høyst ti innsendinger kan vente på
   inntak når agenter sender inn, så en misforståelse ikke tømmer kilden.
4. Skjemaet og handlingen lagrer, bestiller kjøring og legger inn oppfølging gjennom samme funksjon
   (`submitRecipes`). Flere lenker gir én kjøring. Sider vi alt har, sendes ikke inn igjen.
5. Når kilden svarer 429 eller 503, prøver crawleren inntil tre ganger til med økende pause (høyst to minutter).
   Får den fortsatt nei, står innsendingen urørt til neste inntak.

## Konsekvenser

- Repo-eier kan bestille oppskrifter uten å lime inn lenker. Kontrollen, publiseringsporten og «Gjør synlig» er
  uendret.
- Nye kilder, og oppskrifter agentene selv ønsker seg, krever fortsatt repo-eiers ja.
