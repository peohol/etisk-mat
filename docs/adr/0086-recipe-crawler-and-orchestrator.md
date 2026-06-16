# ADR 0086: Oppskrifts-crawler (Wikibooks Cookbook) + orkestrator

Status: akseptert
Dato: 2026-06-15

> **Oppdatering (ADR 0087):** Henteren bruker IKKE lenger action-API-et `/w/api.php` – Wikimedias
> robots.txt har `Disallow: /w/`, så det endepunktet er robots-nektet (en live crawl hentet 0
> sider). Crawleren henter nå wikiteksten via den robots-tillatte leser-stien
> `/wiki/<tittel>?action=raw` (med manuell `#REDIRECT`-følging). Se
> `docs/adr/0087-recipe-crawler-leser-sti-action-raw.md`. Referansene til «MediaWiki-API-et» under
> skal leses i lys av dette.

## Kontekst

ADR 0051/0052 vedtok at oppskrifter kan crawles, men KUN fra domener som er menneskelig godkjent i
kilderegisteret (`approved` + `allowedUse: full` + `recipe`), og at henteregler håndheves i
deterministisk kode. Fram til nå har ingen oppskriftskilde vært godkjent, og innboksen
(`data/pipeline/inbox/`) er fylt manuelt. Det var det største hinderet for ekte autonomi: agenten
kunne standardisere og skåre en oppskrift, men ikke selv skaffe den.

Repo-eier har nå (2026-06-15) tatt lisensbeslutningen: **fri crawling tillates på Wikibooks
Cookbook** (`en.wikibooks.org/wiki/Cookbook:`), som er åpent CC BY-SA 3.0-lisensiert. Vi velger ut
et lite, kuratert utvalg (5 enkle oppskrifter) for et første gjennomløp.

Samtidig manglet en **orkestrator**: hvert pipeline-steg måtte trigges manuelt, og de
deterministiske stegene (acquire-gaps, bevis, skåring) krevde egne kommandoer.

## Beslutning

### 1. Wikibooks Cookbook godkjent som første crawlekilde

Ny `SourceRecord` `src-wikibooks-cookbook` (`approved` + `allowedUse: full` + `recipe`),
`retrievalMethodsAllowed: ["api", "manual"]` (crawleren henter via MediaWiki-API-et; fil-innboksen
regnes som manuell registrering av import-gaten, ADR 0053/0055). Lisens CC BY-SA 3.0 krever
attribusjon + share-alike – vi henter kun strukturerte fakta (ingredienslinjer, trinn, tider,
porsjoner), omskriver dem til stilguiden, og oppgir «Kilde/inspirert av Wikibooks Cookbook». Se
`docs/source-policy/reviews/wikibooks-cookbook.md`.

### 2. Crawler-pakke `@etisk-mat/recipe-crawler`

Deterministisk, testbar crawler med ett tynt nettverkslag:

- **`robots.ts`** – avhengighetsfri robots.txt-parser (mest spesifikke User-Agent-gruppe vinner;
  lengste matchende regel vinner; Allow > Disallow ved lik lengde; crawl-delay). Ren.
- **`wikibooksApi.ts`** – ENESTE nettverkslag: henter robots.txt + sidens wikitekst via
  `action=query&prop=revisions` (følger redirects), identifiserende User-Agent
  (`EtiskMatBot/0.1 …`), injiserbar `fetch`. Manglende side ⇒ `null` (ingen oppdiktet oppskrift).
- **`seed.ts`** – kuratert frøliste (5 oppskrifter på `Cookbook:`-navnerommet). Vi henter et
  begrenset utvalg, ikke samlingen (databasevern, ADR 0051).
- **`crawl.ts`** – ren planlegger (`planCrawl`: dropper allerede sette URL-er via
  `normalizeSourceUrlKey`, kapper til `limit`) + `crawlWikibooksCookbook` (robots-respekt,
  rate limit via crawl-delay, bygger innboks-elementer). Pause mellom faktiske kall.

### 3. CLI-er i worker

- **`pnpm pipeline crawl [--limit N] [--dry-run]`** (`crawlCli.ts`) – kjører crawleren og skriver
  innboks-elementer. Gating: kilden må være godkjent (vennlig sjekk; import-gaten håndhever uansett).
  Hopper over URL-er pipelinen allerede kjenner (kø + korpus + innboks).
- **`pnpm pipeline run [--crawl] [--limit N] [--no-acquire-gaps] [--dry-run]`**
  (`orchestrateCli.ts`) – orkestratoren: (1) valgfri crawl, (2) `start` hvert innboks-element,
  (3) avanser hver kandidat så langt det går. DETERMINISTISKE steg (acquire-gaps, bevis, skåring)
  kjøres direkte; KI-steg kjøres via en injisert `respond`-funksjon (modellklient). Uten `respond`
  stopper den ved hvert KI-steg og rapporterer nøyaktig hvilken prompt-fil som venter – da tar en
  Claude Code Routine over (fil-håndtrykket, ADR 0053). Med `respond` (f.eks. den sovende
  Anthropic-adapteren når API-nøkkel finnes, ADR 0050) går løypa helt til `published`/`needs_review`.

Determinismen, låsene, statusmaskinen og provenance er nøyaktig som ved manuell `submit`;
orkestratoren styrer bare rekkefølgen.

## Konsekvenser

- Plattformen kan nå **selv skaffe** oppskrifter fra en godkjent kilde og kjøre dem gjennom hele
  løypa. Med en modellklient er løypa fullt autonom; uten, er den «ett tastetrykk + Routine».
- **Manuelt steg som gjenstår (repo-eier):** legg `en.wikibooks.org` i miljøets
  egress-allowlist. Uten det blokkeres henting (HTTP 403); crawleren feiler da forklarende uten å
  finne på data. Crawler-koden er testet med injisert `fetch` (ingen live nettverk i CI).
- Henteregler er deterministiske (robots/UA/rate limit/snapshot/seen-sjekk); KI utvider aldri
  kildelisten (ADR 0051).
- Gjenstår: koble crawl/run inn i en Routine-trigger; per-domene utvidelse krever ny menneskelig
  godkjenning; `apply-recipe-reviews` + `sync:recipes` kan på sikt kjøres av orkestratoren.
