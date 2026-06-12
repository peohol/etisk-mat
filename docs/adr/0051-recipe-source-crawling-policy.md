# ADR 0051: Kildepolicy for oppskrifter – crawling kun fra godkjente domener

- Status: Akseptert (vedtatt av repo-eier 2026-06-12; endret et ikke-forhandlelig prinsipp)
- Dato: 2026-06-12
- Relatert: ADR 0008 (kilderegister `SourceRecord`), `docs/source-policy/source-approval-policy.md`,
  ADR 0052 (agentpipeline – crawler-steget er gatet på denne ADR-en), CLAUDE.md («Ingen fri
  crawling» / «Ikke scrape eller crawle noe»)

## Kontekst

Repo-eier ønsker at plattformen på sikt skal finne, vurdere og publisere oppskrifter **helautomatisk**
(se ADR 0052). Dagens policy sier «ingen crawling», noe som var riktig for grunnmur-fasen, men som
ikke skalerer til målet. Repo-eiers utgangspunkt: siden alle oppskrifter omformuleres før publisering,
er det ikke juridisk grunnlag for å la være å publisere dem.

### Juridisk vurdering (ikke juridisk rådgivning)

Kjernen i resonnementet er riktig, men trenger tre presiseringer:

1. **Opphavsrett beskytter uttrykk, ikke fakta/metode.** En ingrediensliste og en fremgangsmåte er i
   hovedsak ikke vernet; en genuint omskrevet oppskrift kan som hovedregel publiseres lovlig.
   Den **beskrivende prosaen, historiene og bildene** rundt en oppskrift ER derimot vernet og skal
   aldri gjenbrukes – ekstraksjonen tar kun strukturerte fakta.
2. **Databasevern (åndsverkloven § 24, EU/EØS sui generis):** systematisk uttrekk av vesentlige
   deler av ett nettsteds *samling* kan krenke databaserettigheter selv om hver enkelt oppskrift er
   fri. Mange oppskrifter fra mange kilder er trygt; å tømme én side er det ikke.
3. **Vilkår, robots.txt og god skikk:** å ignorere nettsteders bruksvilkår og robots.txt er juridisk
   gråsone (og markedsføringslovens generalklausul kan i teorien ramme systematisk snylting), men er
   først og fremst en omdømmerisiko for en plattform som har etikk og sporbarhet som merkevare.

## Beslutning

Prinsippet endres fra «ingen crawling» til **«crawling kun fra godkjente domener»**:

1. **Domene-nivå-godkjenning.** Crawleren henter KUN fra domener som har et `SourceRecord` med
   `approvalStatus = approved`, **`allowedUse = full`** og dimensjonen `recipe` i
   `allowedForDimensions` (vokabularet har allerede `recipe` – ingen domeneendring trengs).
   `full` kreves fordi vi gjengir omskrevet innhold i produktet; `metadata_only`/`reference_only`/
   `restricted` gir IKKE crawlinggrunnlag – samme regel som bevis-gaten
   (`assessEvidenceSourceApproval`) håndhever for faktakilder. Kilde-oppdagelsesagenten
   (`searchSources`, med deterministisk allowlist-håndheving) foreslår domener; godkjenningen er en
   lettvekts menneskelig beslutning per domene, dokumentert i `docs/source-policy/reviews/`.
2. **Godkjenningskriterier per domene:** robots.txt tillater henting; bruksvilkårene forbyr ikke
   gjenbruk av faktainnhold; innholdet er offentlig tilgjengelig uten innlogging/betalingsmur.
3. **Skånsom henting (håndheves i kode, ikke i KI):** respekter robots.txt; identifiserende
   User-Agent; konservative rate limits; **ingen systematisk tømming** av enkeltdomener (tak per
   domene per tidsperiode, konfigurert i crawleren); snapshot + `SourceMetadata` for alt som hentes
   (som i dag).
4. **Kun fakta ut:** ekstraksjonen henter strukturerte felter (tittel, ingredienslinjer, trinn,
   tider, porsjoner, kategori, språk, kilde-URL). Prosa, bilder og kommentarer hentes aldri inn i
   datasettet. All publisert tekst er omskrevet til egen stilguide (ADR 0052).
5. **Attribusjon:** publiserte oppskrifter oppgir opprinnelig kilde («Kilde/inspirert av») – i tråd
   med plattformens provenance-prinsipp.
6. **Advokatsjekk før stor skala:** policyen og praksisen bør vurderes av jurist før kommersiell
   drift i stort volum. Denne ADR-en er en risikoreduserende arbeidspolicy, ikke en juridisk garanti.

### Endringer i styrende dokumenter (gjennomført ved vedtak)

- CLAUDE.md: «Ingen fri crawling»-prinsippet beholdt, men presisert til «kun fra domener godkjent
  for `recipe` i kilderegisteret (ADR 0051)»; «Ikke scrape eller crawle noe»-linjen erstattet med
  henvisning til denne policyen.
- `docs/source-policy/recipe-crawling-policy.md`: operativt policy-dokument for oppskriftskilder
  (godkjenningskriterier, henteregler, sjekkliste per domene).

## Konsekvenser

- Oppskriftsinnhenting kan skaleres og automatiseres (ADR 0052) uten fri crawling.
- Hvert nye domene koster én lettvekts godkjenningsrunde – en bevisst flaskehals som gir kontroll
  med jus og kvalitet, og som kan gjøres mer liberal senere uten arkitekturendring.
- Crawleren blir deterministisk kode med policy-håndheving innebygd; KI-agenter kan aldri utvide
  domenelisten (samme mønster som dagens `enforceSourceAllowlist`).

## Alternativer vurdert

- **Fri crawling («publiser alt vi kommer over»):** avvist – databasevern-, vilkårs- og
  omdømmerisiko, og i strid med plattformens eget provenance-etos.
- **Kun manuell registrering:** avvist – skalerer ikke til målet om helautomatisk drift.

## Aktivering

Vedtatt av repo-eier 2026-06-12; dokumentendringene over er gjennomført. Crawler-koden (ADR 0052
steg 2) kan nå bygges – men hvert enkelt domene må fortsatt godkjennes i kilderegisteret før noe
hentes derfra, og advokatsjekken (punkt 6) står ved lag før kommersiell stor skala.
