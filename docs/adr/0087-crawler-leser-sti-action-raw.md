# ADR 0087: Oppskrifts-crawleren henter via leser-stien (`?action=raw`), ikke action-API-et

Status: akseptert
Dato: 2026-06-15

## Kontekst

ADR 0086 innførte `@etisk-mat/recipe-crawler` og lot den hente wikitekst fra Wikibooks Cookbook via
MediaWiki **action-API-et** (`/w/api.php?action=query&prop=revisions`). Antakelsen – også kodet inn i
en testfikstur («Wikimedia tillater API-tilgang») – var at API-et er åpent for bots.

Ved det **første reelle gjennomløpet** (egress for `en.wikibooks.org` var nå på plass) hentet
crawleren robots.txt med `200 OK`, men hoppet over alle fem frø-oppskriftene med «nektet av robots.txt
(API-endepunktet /w/api.php)». Wikimedia sin robots.txt har nemlig:

```
User-agent: *
Allow: /w/api.php?action=mobileview&
Disallow: /w/
...
```

`Disallow: /w/` nekter altså nettopp `/w/api.php` for vanlige bots (kun smale unntak som
`action=mobileview`). Crawleren oppførte seg KORREKT – den respekterte robots.txt og fant ikke på
data – men designet var uforenlig med kilden. Verifisert med repoets egen robots-parser mot live
robots.txt:

| Sti | Resultat |
| --- | --- |
| `/w/api.php` (det gamle endepunktet) | **DENY** |
| `/api/rest_v1/page/...` (REST) | **DENY** (`Disallow: /api/`) |
| `/wiki/Cookbook:Guacamole` (leser-stien) | **ALLOW** |

Dette er ikke et egress-problem (egress fungerte) og ikke en parser-feil (parseren har rett):
action-API-et er rett og slett robots-nektet, mens **leser-stien `/wiki/` er tillatt**.

## Beslutning

Crawleren henter wikiteksten via den robots-TILLATTE leser-stien med `?action=raw`:

```
GET https://en.wikibooks.org/wiki/<tittel>?action=raw
```

- **Robots:** stien vi vurderer mot robots.txt (`/wiki/<tittel>`) er nå nøyaktig stien vi HENTER fra.
  Det fjerner den tidligere divergensen mellom «sjekket sti» og «hentet sti» (Codex P1 i PR #203) ved
  konstruksjon – det finnes ingen separat `/w/api.php`-sti lenger. `WIKIBOOKS_API_PATH` er fjernet.
- **Samme strukturkilde:** `?action=raw` gir den samme rå wikiteksten action-API-et ville gitt
  (`text/x-wiki`). Ekstraksjons-steget i pipelinen er uendret – det jobber fortsatt mot strukturert
  wikitekst, ikke prosa-rendring/bilder.
- **Skånsomt mot kilden:** `?action=raw` er et LETTERE kall (rå kildetekst, noen få kB) enn å hente
  hele den rendrede HTML-siden (titalls kB). Vi henter fortsatt kun et kuratert, lite utvalg med
  identifiserende User-Agent og rate limit (crawl-delay / minst 1 s mellom kall).
- **Redirects:** action-API-et fulgte `#REDIRECT` med `redirects=1`. `?action=raw` gjør det ikke, så
  crawleren følger `#REDIRECT [[…]]` selv (maks 5 hopp, så bruker den den kanoniske tittelen i URL +
  provenance). Eksempel: `Cookbook:Guacamole` → `Cookbook:Guacamole I`.
- **Manglende side:** HTTP 404 (eller tom side) ⇒ hoppes trygt over (ingen oppdiktet oppskrift), som
  før.

### Hvorfor `?action=raw` på `/wiki/` og ikke HTML-skraping av leser-siden

Begge er robots-tillatt (samme `/wiki/`-sti). Vi valgte `?action=raw` fordi det (a) gir ren,
strukturert wikitekst som ekstraksjons-steget allerede er bygget for – viktig for en ærlig vurdering
av pipeline-kvaliteten – og (b) er et mindre/lettere svar enn full HTML. Robots-protokollen vurderes
på sti (RFC 9309); Wikimedia nekter `/w/` men har bevisst ikke nektet `?action=` på `/wiki/`. Vi
dokumenterer valget åpent her slik at det kan revurderes om Wikimedia skulle stramme inn.

## Konsekvenser

- Crawleren fungerer nå mot den faktiske kilden: første crawl hentet 4 av 5 frø (Guacamole, Hummus,
  Basic Vinaigrette, Pancake). «Cookbook:Tomato Soup» finnes ikke (404) og ble korrekt hoppet over –
  frølisten har en foreldet tittel, men det rettes ikke her (ingen oppdiktede titler).
- ADR 0086 står som historisk vedtak; hente-MEKANISMEN der (action-API-et) er erstattet av denne ADR.
  Prosa som navnga `/w/api.php` er oppdatert i kilderegisteret og kildevurderingen.
- Robots-respekt, identifiserende UA, rate limit, snapshot og seen-sjekk er uendret. KI utvider
  fortsatt aldri kildelisten (ADR 0051). Per-domene-utvidelse krever ny menneskelig godkjenning.
