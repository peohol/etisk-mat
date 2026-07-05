# ADR 0166: Hele siden inntil videre stengt for visning (kun innlogget admin)

Status: akseptert
Dato: 2026-07-05

## Kontekst

Plattformen er fortsatt grunnmur/eksempeldata (skår merket `isExampleData`, ikke ferdig kuratert
innhold). Repo-eier vil inntil videre holde HELE siden lukket for offentlig visning, ikke bare
`/admin`. Tidligere gjerdet middleware kun inn `/admin` (ADR 0047/0105-linjen); resten av siden
(oppskrifter, ingredienser, søk osv.) var åpen for alle.

## Beslutning

Middleware (`apps/web/src/middleware.ts`) krever nå innlogget admin (e-post i `ADMIN_EMAILS`) for
ALT innhold, ikke bare `/admin`. Alle andre forespørsler sendes til innloggingssiden
(`/konto?neste=<sti>`).

Unntakene som må forbli åpne for at innlogging skal virke i det hele tatt, er samlet i den rene
funksjonen `isPublicWhenSiteClosed(pathname)` (`admin-allowlist.ts`, ingen `next/*`-avhengigheter så
den kan brukes i Edge-middleware):

- `/konto` – innloggings-/kontosiden (server actions poster tilbake hit)
- `/auth/*` – auth-flyten (bekreftelseslenke, tilbakekall, passord-reset)
- `/robots.txt` – så søkeroboter får et rent «ikke indekser»

`robots.ts` er endret til `disallow: "/"` mens siden er stengt.

Som før er dette **no-op når Supabase ikke er konfigurert** i miljøet (lokal utvikling/CI): da er
ingenting sensitivt tilkoblet, og siden er åpen slik at utvikling og tester virker uten innlogging.
Admin Server Actions beholder sin egen vakt (`assertAdminAction`), så middleware er ikke eneste
forsvarslinje.

## Konsekvenser

- Offentlig visning er avskrudd med én lettforståelig bryter; å gjenåpne siden senere er å snevre
  `isPublicWhenSiteClosed` ned til det som faktisk skal være offentlig (eller fjerne hele gjerdet og
  gå tilbake til bare `/admin`).
- Innloggede ikke-admins ser heller ikke innholdet – de havner på `/konto`. Det er tilsiktet mens
  siden er stengt.
- `sitemap.xml` gjerdes også inn (ikke i unntakslista); crawlere som respekterer `disallow: "/"`
  henter den uansett ikke.
