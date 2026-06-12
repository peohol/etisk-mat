# Policy for oppskriftskilder og crawling

Operativt policy-dokument for ADR 0051 (vedtatt 2026-06-12). Gjelder KUN dimensjonen `recipe`;
faktakilder for ernæring/miljø/dyrevelferd følger fortsatt `source-approval-policy.md`.

## Prinsipp

Crawling av oppskrifter er tillatt **kun fra domener som er godkjent i kilderegisteret**:
`SourceRecord` med `approvalStatus = approved`, **`allowedUse = full`** og `recipe` i
`allowedForDimensions`. Kravet om `full` er det samme som bevis-gaten håndhever for faktakilder –
`metadata_only`, `reference_only` og `restricted` gir ikke crawlinggrunnlag, siden vi gjengir
omskrevet innhold i produktet. KI-agenter kan foreslå domener, men kan aldri utvide listen selv –
godkjenningen er en menneskelig beslutning per domene, og henteregler håndheves i deterministisk
kode.

## Sjekkliste for godkjenning av et domene

Dokumenteres i `docs/source-policy/reviews/<domene>.md` før domenet settes til
`approvalStatus = approved` med `allowedUse: full`:

1. **robots.txt** tillater henting av oppskriftssidene (sjekk relevante stier og crawl-delay).
2. **Bruksvilkårene** forbyr ikke gjenbruk av faktainnhold/maskinell lesing. Er vilkårene
   uklare, noter det og vurder risiko eksplisitt.
3. **Åpent innhold:** ingen innlogging, betalingsmur eller tekniske sperrer omgås.
4. **Omfangsvurdering:** domenet er én av mange kilder – vi henter et begrenset utvalg, ikke
   samlingen som sådan (databasevernet, åvl. § 24). Sett et tak for domenet (antall
   oppskrifter/tidsperiode) i vurderingen.
5. **Identitet:** noter eier/utgiver og innholdets karakter (privat blogg, redaksjonell side,
   produsentside med egeninteresse – relevant for confidence senere).

## Henteregler (håndheves i crawler-koden, ikke i KI)

- Respekter robots.txt og eventuelle crawl-delay-direktiver.
- Identifiserende User-Agent med kontaktinformasjon.
- Konservative rate limits; aldri parallell-spamming av samme domene.
- Tak per domene per tidsperiode (fra godkjenningsvurderingen) – ingen systematisk tømming.
- Alt som hentes får snapshot + `SourceMetadata` (URL, hentetidspunkt, hash) – som all annen data.
- Treff som allerede ligger i forkastningsarkivet (`rejected_candidates`) hentes ikke på nytt.

## Ekstraksjonsregler (kun fakta)

- Kun strukturerte felter trekkes ut: tittel, ingredienslinjer, trinn (handlinger), tider,
  porsjoner, kategori, språk, kilde-URL.
- **Aldri** beskrivende prosa, historier, kommentarer eller bilder – disse er opphavsrettslig
  vernet og skal ikke inn i datasettet.
- All publisert tekst omskrives til plattformens stilguide (ADR 0052); publiserte oppskrifter
  oppgir opprinnelig kilde («Kilde/inspirert av»).

## Revurdering og forbehold

- Domene-godkjenninger revurderes ved endrede vilkår/robots.txt eller innsigelser fra eier; en
  innsigelse tas til følge ved å sette domenet til `restricted`/`rejected` og stoppe ny henting.
- Policyen er risikoreduserende, ikke en juridisk garanti – advokatvurdering før kommersiell
  drift i stort volum (ADR 0051 punkt 6).
