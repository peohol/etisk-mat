# ADR 0087: Oppskrifts-crawleren henter via leser-stien (`?action=raw`), ikke action-API-et

Status: akseptert
Dato: 2026-06-15

## Kontekst

ADR 0086 ga oss `@etisk-mat/recipe-crawler`, som hentet wikiteksten for hver Cookbook-side via
MediaWiki **action-API-et** `/w/api.php?action=query&prop=revisions`. Da crawleren ble prøvd mot
det live nettstedet hentet den **0 sider**.

Årsaken er robots.txt. Wikimedias robots.txt har `Disallow: /w/`, som dekker hele
`/w/api.php`-endepunktet for generelle bots. Crawlerens egen, deterministiske robots-parser
(`robots.ts`, ADR 0051/0086) kjørt mot den live robots.txt-en bekrefter at `/w/api.php` er
nektet for vår User-Agent. Crawleren respekterte altså robots korrekt – og hoppet derfor over alle
sidene. (Dette er også dokumentert i `robots.test.ts`, som fortsatt asserterer at `/w/api.php` er
disallow-et – den linja forklarer NÅ hvorfor vi ikke bruker API-et.)

Leser-stien `/wiki/<tittel>` er derimot **tillatt** (kun `Special:` o.l. er sperret under `/wiki/`).
Og `/wiki/<tittel>?action=raw` returnerer nøyaktig den samme rene wikiteksten som action-API-et
ville gitt – uten JSON-innpakning, og lettere enn den ferdig-rendrede HTML-en.

## Beslutning

Crawleren henter sidens wikitekst via **leser-stien** `/wiki/<tittel>?action=raw` i stedet for
action-API-et.

- **Hvorfor `action=raw` og ikke HTML?** Vi trenger den STRUKTURERTE wikiteksten (ingredienslister,
  `==`-seksjoner, maler) som ekstraksjons-steget i pipelinen trekker feltene ut av – ikke
  prosa-rendring eller bilder (jf. CC BY-SA-avgrensningen i ADR 0086). `action=raw` gir nettopp
  dette, og er en lettere respons enn den rendrede HTML-en.
- **Redirect-følging:** `action=raw` følger IKKE MediaWiki-redirects (i motsetning til action-API-et
  med `redirects=1`). `fetchCookbookPage` følger derfor `#REDIRECT [[Mål]]` selv: den parser
  måltittelen (stripper `#seksjon`/`|etikett`, trimmer), henter på nytt, og er begrenset til maks 5
  hopp (vern mot redirect-løkker; over det kastes en forklarende feil). Den ENDELIGE, kanoniske
  tittelen brukes i både `title` og leser-`url` (provenance peker på sida vi faktisk hentet).
- **Manglende side:** HTTP 404 eller tom/whitespace-kropp ⇒ `null` (crawleren hopper trygt over;
  ingen oppdiktet oppskrift). Andre ikke-OK svar kaster med en forklarende norsk melding.
- **`pageId`/`revisionId` fjernet:** Disse var kun tilgjengelige via action-API-et og brukes ikke
  nedstrøms (`buildInboxItem` bruker bare `url`/`title`/`wikitext`). Zod-skjemaet `QueryResponse`
  er fjernet sammen med dem.

### Sjekket sti == hentet sti

Tidligere måtte robots sjekkes på BÅDE innholdsstien (`/wiki/…`) OG API-endepunktet (`/w/api.php`),
fordi de var forskjellige (Codex P1, PR #203). Nå er stien vi FAKTISK henter fra
(`/wiki/<tittel>?action=raw`) den samme `/wiki/…`-stien crawleren allerede sjekker per frø
(`isPathAllowed(robots, UA, entry.path)`). Den ene sjekken er derfor korrekt og tilstrekkelig –
bekymringen er løst ved konstruksjon. Redirect-mål holder seg innenfor det tillatte
`/wiki/`-navnerommet.

## Konsekvenser

- En live crawl henter nå faktisk sidene (leser-stien er robots-tillatt), i stedet for å hoppe over
  alt. Den manuelle gjenstående oppgaven (egress-allowlist for `en.wikibooks.org`, ADR 0086) er
  uendret.
- `WIKIBOOKS_API_PATH` og den separate API-robots-sjekken er fjernet fra `crawl.ts`/`index.ts`.
- Prosa som spesifikt navnga `/w/api.php`/«MediaWiki-API-et» er oppdatert til leser-stien
  (`?action=raw`) i kildevurderingen og `src-wikibooks-cookbook`-posten. `retrievalMethodsAllowed`
  forblir `["api", "manual"]` – `action=raw` er fortsatt en programmatisk MediaWiki-henting.
- Crawler-koden er fortsatt fullt testbar offline (injisert `fetch`), nå rutet på leser-URL-en.
