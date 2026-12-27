# ADR 20261227-te5c: Innlogging med passkey og QR-kode

- Status: Vedtatt
- Dato: 2026-12-27
- Bygger på: [ADR 0047](0047-supabase-auth.md)

## Kontekst

Peder bestilte 27.12.2026 innlogging med passkey og med en QR-kode som skannes med mobilen. Engangskoden på e-post
blir værende som reserve og er fortsatt eneste måte å opprette konto på.

## Beslutning

1. **Passkeys kjøres av Supabase Auth**, som lager utfordringene og lagrer de offentlige nøklene. Ingen ny tjeneste.
   Nettleseren signerer med `@simplewebauthn/browser`, og økten settes på serveren som ved de andre måtene.
   Funksjonen er merket som eksperimentell hos Supabase. Appen spør derfor Supabase om den er på, og skjuler
   passkey når svaret ikke er et sikkert ja.
2. **QR-koden er vår egen flyt**, fordi Supabase ikke har den. PC-en viser koden, og en mobil som alt er innlogget,
   godkjenner på `/konto/godkjenn`. PC-en får sin egen økt, så utlogging på den ene påvirker ikke den andre.
3. **To hemmeligheter:** QR-koden inneholder bare den mobilen godkjenner med. Den PC-en henter innloggingen med,
   ligger i en `httpOnly`-kapsel. Et bilde av skjermen gir derfor ingen innlogging. Databasen lagrer bare
   SHA-256 av begge, og bare `service_role` når tabellen `qr_login_requests`.
4. **Mobilen må velge tallet som står på PC-en**, blant tre, og ser hvilken enhet som spør. Feil tall avslår
   forespørselen for godt. Det gjør det vanskeligere å lure noen til å godkjenne en fremmed skjerm.
5. **Tre minutter og én gang:** forespørselen slettes idet PC-en henter innloggingen. Høyst 200 kan vente samtidig.

## Konsekvenser

- En passkey hører til domenet `etiskmat.no`. Byttes domenet, må alle lage nye. Innstillingene står i
  [runbooken](../runbooks/innlogging-med-engangskode.md).
- «Logg ut på alle enheter» sletter ikke passkeys. Mister man en enhet, sletter man også passkeyen på kontosiden.
- Den som lar seg lure til å lese opp tallet for en annen og godkjenner, slipper vedkommende inn. Mobilen advarer
  mot det. Passkey har ikke denne svakheten.
