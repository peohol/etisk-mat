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
3. Uansett hvilket du velger: merk deg URL-en. Appen leser produksjonsdomenet automatisk fra Vercels
   egen miljøvariabel `VERCEL_PROJECT_PRODUCTION_URL` i runtime (brukes til SEO-metadata, `robots.txt`
   og sitemap) – ingen manuell konfigurasjon trengs for et *.vercel.app-domene.
4. **Har du et eget domene** (f.eks. `www.etiskmat.no`): sett i tillegg miljøvariabelen `SITE_URL` (se
   del 3) til nøyaktig den kanoniske adressen du vil bruke, `https://www.etiskmat.no`. Da peker
   metadata/`robots.txt`/`sitemap.xml` alltid på akkurat det domenet, uavhengig av om Vercel ellers
   ville valgt apex (`etiskmat.no`) framfor `www`. Sørg også for at det ene domenet **omdirigerer** til
   det andre i Vercel (Settings → Domains → velg primærdomene) så all trafikk havner på samme kanoniske
   adresse.

## 3. Sett miljøvariabler for Production

> **Hvilket Supabase-prosjekt?** For **v1-lansering** (alt innhold er eksempeldata, ADR-merket) er
> beslutningen (repo-eier, 2026-07-02) å bruke det **eksisterende `etisk-mat-dev`-prosjektet** også som
> produksjonsdatabase. Grunnen: dev-prosjektet har allerede kjørt alle migrasjonene OG seedet hele
> korpuset, så live-sidene viser ekte data umiddelbart – ingen ny migrering/seeding trengs. **Konsekvens:**
> ikke kjør destruktive dev-verktøy (`pnpm reset:dev-corpus`, re-seed) mot prosjektet så lenge det
> betjener produksjon. Et **eget, adskilt produksjonsprosjekt** bør opprettes før det samler seg reelle
> brukerdata – da kjøres `supabase/migrations/*.sql` + `pnpm seed:published-corpus` mot det nye prosjektet
> først (se `migrate-supabase-development.md`/`seed-published-corpus-dev.md`), og miljøvariablene under
> peker dit i stedet.

Gå til **Settings → Environment Variables**. For hver variabel: lim inn navn + verdi, og huk av
**kun** «Production» i miljø-nedtrekket (IKKE «Preview»/«Development» – prod-hemmeligheter skal ikke
lekke til preview-deploys på åpne PR-er).

Hent verdiene fra Supabase-prosjektet du bruker som produksjonsdatabase (v1: `etisk-mat-dev`) –
Supabase-dashbord → prosjektet → **Project Settings → API**:

| Variabel | Hvor du finner verdien | Kommentar |
|---|---|---|
| `SUPABASE_URL` | Project Settings → API → **Project URL** | `https://<ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API → **service_role** (secret) | Omgår RLS – ALDRI i klientkode, kun server-side. Vercel krypterer den. |
| `SUPABASE_ANON_KEY` | Project Settings → API → **anon/public** | Brukes til innlogging (auth), designet for å kunne være offentlig. |
| `ADMIN_EMAILS` | (du bestemmer selv) | Komma-/mellomromseparerte e-postadresser som skal ha admin-tilgang på `/admin`. **Uten denne har INGEN admin-tilgang i produksjon** – appen feiler trygt lukket, men ingen kan da bruke admin-flaten. |
| `SITE_URL` | (kun ved eget domene) | Kanonisk adresse for metadata/`robots.txt`/`sitemap.xml`, f.eks. `https://www.etiskmat.no`. Kan stå tom på et *.vercel.app-domene (utledes automatisk). |

Valgfrie (sett kun de du faktisk skal bruke i produksjon – uten dem er den tilhørende funksjonen
avslått, ikke krasjende):

| Variabel | Slår på |
|---|---|
| `ANTHROPIC_API_KEY` | Direkte modell-tilkobling for agent-laget (ADR 0050) – IKKE nødvendig i dag, agentene kjøres via Claude Code Routines. La stå tom inntil videre. |
| `OPENAI_API_KEY` | KI-generering av bilder (ADR 0150) – sovende inntil du evt. slår den på. |
| `HELSEDIR_SUBSCRIPTION_KEY` | Helsedirektoratets Innholdstjeneste-API (kun brukt i innhentingsskript, ikke web-runtime). |
| `KASSALAPP_API_TOKEN` | Kassalapp-priser: innhentingsskript og agentenes prisoppslag i nettappen (ADR 0179). Uten den kan agentene ikke fylle prishull. |

## 4. Tillat innlogging fra produksjons-domenet (Supabase Auth)

Uten dette feiler innlogging/registrering på det nye domenet (Supabase avviser redirect-URL-er den ikke
kjenner). I appen bygges auth-redirects fra forespørselens eget domene (`origin`), så produksjons-domenet
må stå på Supabase sin allowlist.

1. Noter produksjons-URL-en fra **Vercel → Settings → Domains** (f.eks. `https://etisk-mat-web.vercel.app`).
2. Supabase-dashbord → prosjektet → **Authentication → URL Configuration**.
3. Sett **Site URL** til produksjons-URL-en (med `https://`).
4. Under **Redirect URLs**, legg til produksjons-URL-en med `/**` på slutten
   (f.eks. `https://etisk-mat-web.vercel.app/**`) og lagre.

## 5. Trigge en produksjons-deploy

Etter at miljøvariablene er lagret:

1. Gå til **Deployments**-fanen.
2. Enten: push/merge til `main` (Vercel deployer `main` til produksjon automatisk som standard), eller
3. Klikk **⋯** på en eksisterende deployment → **Promote to Production**.

## 6. Verifiser at det faktisk virker

Åpne produksjons-URL-en i nettleseren og sjekk:

- [ ] Forsiden laster uten feil.
- [ ] `/oppskrifter` og `/ingredienser` viser ekte data (bekrefter at live-DB-lesingen fungerer i
      prod-miljøet).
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
