# Innlogging med engangskode

Beslutning: [ADR 0047](../adr/0047-supabase-auth.md), tillegg 26.12.2026. Kodene lages og sendes av Supabase Auth.
Innstillingene ligger i Supabase-dashbordet for `etisk-mat-dev`, ikke i koden, og må settes på nytt i et nytt
prosjekt.

| Hvor (Authentication →) | Innstilling | Verdi |
|---|---|---|
| Emails → Templates → Magic link or OTP | Subject | `{{ .Token }} er koden din til Etisk mat` |
| | Body | innholdet i `supabase/templates/engangskode.html` |
| Emails → Templates → Confirm sign up | Subject og body | samme som over (brukes første gang en ny adresse logger inn) |
| Sign In / Providers → Email | Email OTP Expiration | `600` sekunder |
| | Email OTP Length | `8` |
| Emails → SMTP Settings | Custom SMTP | på. Uten den sender Supabase bare noen få e-poster i timen, og bare til prosjektets egne medlemmer |

Endres varigheten, må teksten i malen endres også.

## Feilsøking

- **Koden kommer ikke fram:** se etter `mail` i loggen for Auth i Supabase, og deretter leveringen hos
  e-posttjenesten. Be brukeren se i søppelposten.
- **«Ingen ny kode er sendt ennå»:** Supabase sender høyst én kode i minuttet til samme adresse.
- **E-posten har en lenke i stedet for en kode:** malen er tilbakestilt til standard.
- **Testene** (e2e) sender ikke e-post. De lager et engangstoken med service-nøkkelen og bruker `/auth/confirm`.
