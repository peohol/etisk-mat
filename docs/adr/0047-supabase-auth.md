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

## Tillegg (2026-12-26): engangskode på e-post i stedet for passord

Peder bestilte 26.12.2026 at passord avvikles. Beslutning:

1. **Innlogging skjer med en engangskode på e-post** (`signInWithOtp` og `verifyOtp`). Ett skjema for nye og
   eksisterende kontoer, og samme svar enten adressen har konto eller ikke. En ny konto opprettes når koden
   bekreftes.
2. **E-posten har bare en kode, ingen lenke.** E-postfiltre åpner lenker på forhånd og ville brukt den opp, og
   koden virker selv om e-posten leses på en annen enhet. Malen ligger i `supabase/templates/engangskode.html`,
   og innstillingene i [runbooken](../runbooks/innlogging-med-engangskode.md).
3. **Åtte siffer og ti minutters varighet.** Supabase begrenser antall forsøk per adresse på nettet, ikke per
   konto, så lengden er det som gjør gjetting urealistisk.
4. **Sletting av konto bekreftes med en ny kode**, så en kapret økt alene ikke er nok.
5. **Overgang i to steg:** passord lå igjen som reserve til kodene var bekreftet i drift. Deretter ble
   passordfeltet fjernet, og de lagrede passordene erstattet med tilfeldige verdier ingen kjenner.

Registrering med passord, passordbytte, «Glemt passord» og rutene `/auth/callback` og `/auth/reset` er fjernet.
Den som mister tilgangen til e-posten sin, kommer ikke inn på kontoen. Det gjaldt også før, fordi nytt passord
ble satt via e-post.

**Innloggingen varer til man logger ut** (Peder 27.12.2026). Informasjonskapselen varer i 400 dager og fornyes ved
bruk. «Logg ut» gjelder bare enheten man er på; «Logg ut på alle enheter» er for en mistet eller delt enhet. Et
kort avbrudd hos Supabase logger ikke brukeren ut. Dette forutsetter at tidsgrensene for økter («Time-box user
sessions» og «Inactivity timeout») er av i Supabase.
