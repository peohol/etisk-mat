# ADR 20261226-h56t: Databasefeil viser aldri skjulte oppskrifter

- Status: Akseptert
- Dato: 2026-12-26
- Bygger på: ADR 0143 (oppskrifter leses live), ADR 0172 (synlighet i katalogen)
- Erstatter: feilhåndteringen i ADR 0085 («fail-open» for skjul/slett) og reserveløsningen på nettstedet i ADR 0143

## Kontekst

Svarte ikke databasen, viste nettstedet oppskriftene fra filene. Der betyr `published` bare at oppskriften er
ferdig, ikke at noen har gjort den synlig, så coleslaw og andre upubliserte retter ville dukket opp
([#721](https://github.com/peohol/etisk-mat/issues/721)). Feilet bare lista over skjulte og slettede
oppskrifter, ble de også synlige.

## Beslutning

1. **Svarer ikke databasen, sier siden fra** («Oppskriftene kan ikke hentes nå») i stedet for å vise noe vi ikke
   vet er synlig. Det gjelder både oppskriftene og lista over skjulte og slettede. Koden kaster
   `CatalogueUnavailableError`, og `app/error.tsx` viser meldingen.
2. **Mangler databaseoppsettet på nettstedet** (`VERCEL` er satt), regnes det som samme feil.
3. **Lokalt og i CI uten database** vises fortsatt hele korpuset fra filene.

Vi vurderte å lagre en kopi av lista over synlige oppskrifter i repoet. Den ville blitt utdatert hver gang noen
skjuler en oppskrift, og dermed gitt samme feil sjeldnere.

## Konsekvenser

- Sider som viser oppskrifter, er nede så lenge databasen er det, også ingrediens- og kontosidene som lister
  oppskrifter. Sider uten oppskrifter virker som før.
- Sitemap feiler også, så søkemotorene beholder forrige utgave.
