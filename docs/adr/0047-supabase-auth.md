# ADR 0047: Supabase Auth – server-side innlogging med e-post

- Status: Akseptert
- Dato: 2026-06-11
- Relatert: ADR 0043/0046 (brukerlaget), auth-sporet

## Kontekst

Repo-eier har opprettet Supabase-prosjektet og slått på Email-provider. Kravet er innlogging med
e-post som brukernavn og minimalt med personopplysninger. CI har secrets `SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY` og `SUPABASE_DB_URL` fra før.

## Beslutning

1. **All auth skjer server-side** (cookie-økt via `@supabase/ssr` i Server Components/Actions +
   middleware for token-fornyelse). Ingen Supabase-kall fra nettleseren → **ingen `NEXT_PUBLIC_*`-
   variabler trengs**. Appen leser `SUPABASE_URL` + `SUPABASE_ANON_KEY` (med `NEXT_PUBLIC_*` som
   fallback om de skulle finnes).
2. **Én ny hemmelighet trengs: `SUPABASE_ANON_KEY`** (anon/publishable; designet for å kunne være
   offentlig – RLS begrenser den). `service_role` brukes ALDRI i auth-/brukerflyt, kun i server-
   import/admin. NB: GitHub-secrets når bare CI – kjøretidsmiljøet (Vercel) må ha de samme
   variablene i sine project settings.
3. **`/konto`**: innlogging/registrering (e-post + passord) og innlogget visning med utlogging.
   Degraderer pent («ikke konfigurert») i miljøer uten nøkler. Norsk klartekst-feilmeldinger.
4. **Per-bruker-RLS** (migrasjon `20260611150000`): `auth.uid() = user_id` for skriv på
   `user_ratings`/`favorites` (les: alle innloggede – aggregater er offentlige i appen);
   `user_preferences` er helt private. Policyblokken er BETINGET på at `auth.uid()` finnes, så
   plain-Postgres-CI fortsatt går grønt.

## Personvern

Kun e-post (forvaltet av Supabase `auth.users`) + uuid. Ingen navn/adresse/telefon/profilbilde.
Registreringsskjemaet sier dette eksplisitt.

## Konsekvenser

- Innlogging virker så snart `SUPABASE_URL`/`SUPABASE_ANON_KEY` settes i kjøretidsmiljøet og
  migrasjonene er kjørt mot prosjektet.
- Neste steg: koble favoritter/vurderinger/preferanser til innlogget bruker i UI, og mate lagrede
  preferanser inn i oppskriftsfiltre + «hva kan jeg lage».

## Tillegg (2026-06-11): bekreftelse + kontosletting

- **E-postbekreftelse** krever to ting: (1) callback-ruter i appen – `/auth/callback`
  (`exchangeCodeForSession`, PKCE/code-flyt) og `/auth/confirm` (`verifyOtp` via `token_hash`); og
  (2) at Supabase-prosjektets **Site URL** og **Redirect URLs** peker på det faktiske domenet
  (Vercel), ikke `localhost`. Uten (2) får brukeren en bekreftelseslenke som ikke virker. Brukeren
  blir likevel opprettet ved registrering (auth.users); bekreftelsen setter bare `email_confirmed_at`.
- **Kontosletting** (`deleteAccount`): server-handling med service_role (`auth.admin.deleteUser`).
  Sletter først brukerens data (user_ratings/favorites/user_preferences – ingen FK til auth.users),
  deretter selve auth-brukeren. To-trinns bekreftelse i UI.
