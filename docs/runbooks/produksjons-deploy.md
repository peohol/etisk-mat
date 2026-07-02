# Runbook: sette opp produksjons-deploy på Vercel

> **Status:** Vercel-prosjektet `etisk-mat-web` (root `apps/web`) er koblet til og bygger
> **preview-deployments** automatisk på hver PR. Denne runbooken er de gjenværende, **manuelle**
> stegene i Vercel-dashbordet for å få en ekte **produksjons-deploy** – domene, miljøvariabler/secrets
> og verifisering. Ingen KI-agent har tilgang til Vercel-dashbordet eller en Vercel-API-nøkkel i denne
> økten, så dette MÅ gjøres av repo-eier. Kodesiden (build, `robots.txt`/sitemap, `metadataBase`,
> feilhåndtering ved manglende miljøvariabler) er allerede verifisert produksjonsklar – se sjekklisten
> nederst.

## Hvorfor dette er manuelt

Vercel-prosjektinnstillinger (domene, miljøvariabler, secrets) endres i Vercel sitt eget dashbord.
Det finnes ingen kobling fra dette repoet eller fra Claude Code til Vercel-kontoen din – derfor må du
klikke deg gjennom stegene under selv. Det tar under 10 minutter.

## 1. Logg inn i Vercel

Gå til <https://vercel.com>, logg inn med kontoen som eier prosjektet, og åpne prosjektet
**`etisk-mat-web`**.

## 2. Velg domene

1. Gå til **Settings → Domains**.
2. Du har to valg:
   - **Bruk Vercels gratis subdomene** (f.eks. `etisk-mat-web.vercel.app`) – krever ingen handling,
     det finnes allerede. Enklest for en første produksjonslansering.
   - **Bruk et eget domene** (f.eks. `etiskmat.no`) – skriv inn domenet under «Add», og følg Vercels
     instruksjoner for å peke domenets DNS til Vercel (enten ved å endre nameservere hos
     domeneregistraren, eller legge til en `A`/`CNAME`-post Vercel oppgir). Dette krever at du eier
     domenet fra før.
3. Uansett hvilket du velger: merk deg URL-en. Den trengs IKKE noe sted i repoet – appen leser den
   automatisk fra Vercels egen miljøvariabel `VERCEL_PROJECT_PRODUCTION_URL` i runtime (brukes til
   SEO-metadata, `robots.txt` og sitemap).

## 3. Sett miljøvariabler for Production

Gå til **Settings → Environment Variables**. For hver variabel: lim inn navn + verdi, og huk av
**kun** «Production» i miljø-nedtrekket (IKKE «Preview»/«Development» – prod-hemmeligheter skal ikke
lekke til preview-deploys på åpne PR-er).

Hent verdiene fra **produksjons-Supabase-prosjektet** (ikke DEV-prosjektet migreringene kjøres mot) –
Supabase-dashbord → prosjektet → **Project Settings → API**:

| Variabel | Hvor du finner verdien | Kommentar |
|---|---|---|
| `SUPABASE_URL` | Project Settings → API → **Project URL** | `https://<ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API → **service_role** (secret) | Omgår RLS – ALDRI i klientkode, kun server-side. Vercel krypterer den. |
| `SUPABASE_ANON_KEY` | Project Settings → API → **anon/public** | Brukes til innlogging (auth), designet for å kunne være offentlig. |
| `ADMIN_EMAILS` | (du bestemmer selv) | Komma-/mellomromseparerte e-postadresser som skal ha admin-tilgang på `/admin`. **Uten denne har INGEN admin-tilgang i produksjon** – appen feiler trygt lukket, men ingen kan da bruke admin-flaten. |

Valgfrie (sett kun de du faktisk skal bruke i produksjon – uten dem er den tilhørende funksjonen
avslått, ikke krasjende):

| Variabel | Slår på |
|---|---|
| `ANTHROPIC_API_KEY` | Direkte modell-tilkobling for agent-laget (ADR 0050) – IKKE nødvendig i dag, agentene kjøres via Claude Code Routines. La stå tom inntil videre. |
| `OPENAI_API_KEY` | KI-generering av bilder (ADR 0150) – sovende inntil du evt. slår den på. |
| `HELSEDIR_SUBSCRIPTION_KEY` | Helsedirektoratets Innholdstjeneste-API (kun brukt i innhentingsskript, ikke web-runtime). |
| `KASSALAPP_API_TOKEN` | Kassalapp-priser (kun innhentingsskript, ikke web-runtime). |

> **Viktig:** dette skal være et **eget** produksjons-Supabase-prosjekt (eller minst en bevisst
> beslutning om å bruke samme DEV-prosjekt for v1) – ikke bland sammen med prosjektet migrasjonene
> testes mot i CI. Kjør `supabase/migrations/*.sql` mot produksjons-prosjektet først (samme
> fremgangsmåte som `docs/runbooks/migrate-supabase-development.md`, men mot prod-prosjektets
> connection-string) og seed korpuset (`pnpm seed:published-corpus`, se
> `docs/runbooks/seed-published-corpus-dev.md`) før du peker produksjons-URL-en dit – ellers viser
> live-sidene en tom katalog.

## 4. Trigge en produksjons-deploy

Etter at miljøvariablene er lagret:

1. Gå til **Deployments**-fanen.
2. Enten: push/merge til `main` (Vercel deployer `main` til produksjon automatisk som standard), eller
3. Klikk **⋯** på en eksisterende deployment → **Promote to Production**.

## 5. Verifiser at det faktisk virker

Åpne produksjons-URL-en i nettleseren og sjekk:

- [ ] Forsiden laster uten feil.
- [ ] `/oppskrifter` og `/ingredienser` viser ekte data (bekrefter at live-DB-lesingen mot
      **produksjons**-Supabase fungerer – ikke bare mot dev slik preview-deploys har testet).
- [ ] `<domene>/robots.txt` viser reglene og en `sitemap`-linje som peker til riktig domene.
- [ ] `<domene>/sitemap.xml` viser en liste med URL-er (statiske sider + oppskrifter/ingredienser).
- [ ] Logg inn som en av e-postadressene i `ADMIN_EMAILS` og bekreft at `/admin` er tilgjengelig – og
      at en ANNEN, ikke-listet e-post IKKE slipper inn.
- [ ] Sjekk Vercels **Runtime Logs** for feil de første minuttene etter deploy.

## Sjekkliste: kodesiden er allerede verifisert (ingen handling nødvendig)

Gjort som del av denne produksjonsklargjøringen (se PR-en denne runbooken kom inn i):

- `pnpm lint` / `pnpm typecheck` / `pnpm test` / `next build` er alle grønne.
- Alle Supabase-relaterte miljøoppslag (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
  `SUPABASE_ANON_KEY`) degraderer trygt (returnerer `null`/tom liste) hvis miljøvariabelen mangler –
  ingen krasj ved bygg eller i runtime.
  Ingen `NEXT_PUBLIC_*`-variabel eksponerer `SUPABASE_SERVICE_ROLE_KEY` eller `ADMIN_EMAILS` til
  nettleseren.
- Ingen hardkodede `localhost`-URL-er i produksjonskode (kun i tester).
- `metadataBase` (SEO/deling) og `robots.txt`/`sitemap.xml` er lagt til og løser domenet automatisk fra
  Vercels egne `VERCEL_PROJECT_PRODUCTION_URL`/`VERCEL_URL`-variabler – ingen manuell domene-konfigurasjon
  i repoet trengs.
