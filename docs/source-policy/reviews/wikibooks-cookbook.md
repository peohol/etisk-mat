# Kildevurdering: Wikibooks Cookbook (`src-wikibooks-cookbook`)

Beslutningsprotokoll for godkjenning av **Wikibooks Cookbook** som crawlekilde for dimensjonen
`recipe`. Følger sjekklisten i `docs/source-policy/recipe-crawling-policy.md` (ADR 0051) og er
plattformens **første godkjente oppskrifts-crawlekilde** (ADR 0086).

- **Identitet/utgiver:** `en.wikibooks.org/wiki/Cookbook:` – et åpent, fellesskapsdrevet
  kokebok-prosjekt under Wikimedia Foundation. Ikke en redaksjonell/fagfellevurdert kilde;
  kvaliteten varierer per oppskrift. Relevant for confidence: oppskriftsstrukturen er nyttig, men
  faktapåstander (næring/miljø/velferd) belegges av fagagentene mot egne godkjente kilder – aldri av
  oppskriftsteksten.
- **Innholdets karakter:** Generiske basisoppskrifter. Vi henter et **kuratert, lite utvalg**
  (frølisten i `@etisk-mat/recipe-crawler`), ikke samlingen som sådan.

## Sjekkliste (recipe-crawling-policy.md)

1. **robots.txt:** Wikimedias robots.txt har `Disallow: /w/`, så action-API-et (`/w/api.php`) er
   robots-nektet for generelle bots – men leser-stien `/wiki/` er tillatt. Crawleren henter derfor
   wikiteksten via leser-stien `/wiki/<tittel>?action=raw` (ADR 0087), ikke via API-et. Den henter
   robots.txt først og håndhever `Disallow`/`Allow` + `Crawl-delay` deterministisk i kode
   (`@etisk-mat/recipe-crawler/robots.ts`) for vår User-Agent. Ved tvil/avslag hentes ingenting.
2. **Bruksvilkår:** Wikibooks-innhold er dobbeltlisensiert **CC BY-SA 3.0** (+ GFDL). Maskinell
   lesing og gjenbruk av faktainnhold er tillatt med kildeangivelse og share-alike. Vi gjengir kun
   strukturerte fakta og omskriver dem til stilguiden.
3. **Åpent innhold:** Ingen innlogging, betalingsmur eller tekniske sperrer omgås. Leser-stien
   (`?action=raw`) er åpen.
4. **Omfangsvurdering:** Vi henter et begrenset, kuratert utvalg: frølisten og sider en redaktør lenker til
   i «Ny oppskrift», høyst ti per kjøring (ADR 20261226-0mm0). Ingen
   systematisk tømming av domenet (databasevern, åvl. § 24). Tak settes av frølisten + crawler-
   rate limits.
5. **Henteregler (kode, ikke KI):** identifiserende User-Agent med kontaktinfo, robots-respekt,
   konservativ rate limit (15 sekunder mellom sidene, eller crawl-delay når den er lengre), snapshot + hash (`SourceMetadata`), og forfilteret
   (`normalizeSourceUrlKey`) hindrer re-henting av kjente kildesider. Svarer Wikibooks «for mange kall»
   (429/503), venter crawleren så lenge som svaret ber om og prøver én gang til; deretter ventes det til
   neste kjøring.

## Lisens og attribusjon (CC BY-SA 3.0)

- **Attribusjon:** Publiserte oppskrifter må oppgi «Kilde/inspirert av Wikibooks Cookbook» med
  lenke til opprinnelig side.
- **Share-alike:** BY-SA krever at avledet verk deles på samme vilkår. Vi gjengir kun
  faktaopplysninger (ingredienslinjer, trinn, tider, porsjoner) som omskrives; den verna prosaen/
  historiene/bildene hentes aldri. Revurder share-alike-konsekvensene før en eventuell bred
  kommersiell relansering.

## Avgrensning

- Godkjenningen gjelder **kun** `recipe`-dimensjonen (oppskriftsstruktur), `approved` +
  `allowedUse: full`. IKKE næring/miljø/pris/dyrevelferd/etikk.
- `retrievalMethodsAllowed: ["api", "manual"]` – crawleren henter via leser-stien
  `/wiki/<tittel>?action=raw` (fortsatt en programmatisk MediaWiki-henting, derav `api`; ADR 0087),
  og fil-innboks-håndtrykket regnes som manuell registrering av import-gaten (ADR 0053/0055).

## Revurdering

Godkjenningen revurderes ved endrede vilkår/robots.txt eller innsigelse fra Wikimedia; en innsigelse
tas til følge ved å sette kilden til `restricted`/`rejected` og stoppe ny henting. Neste planlagte
revurdering: 2027-06-01. Policyen er risikoreduserende, ikke en juridisk garanti – advokatvurdering
før crawling i stort volum (ADR 0051 punkt 6).
