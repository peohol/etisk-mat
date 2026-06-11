# ADR 0048: Preferanse-skjema (filtre, utelat/erstatt, lagret pantry)

- Status: Akseptert
- Dato: 2026-06-11
- Relatert: ADR 0045/0046/0047 (preferanser, brukerlag, auth)

## Beslutning

- **`UserPreferences.pantryIngredientIds`** (nytt felt): lagret «hva har jeg»-utvalg, så brukeren
  slipper å fylle ut på nytt. Ny kolonne `pantry_ingredient_ids jsonb` (migrasjon `20260611160000`).
- **`/konto`** (innlogget): preferanse-skjema – pantry, utelat kategorier, erstatt kjøtt/fisk med
  valgte alternativer, og standard oppskriftsfiltre (diett, minste helseskår, kun kildebelagt, skjul
  foreløpige, sortering). Lagres via server-handling med auth-klient (RLS: kun egen rad).
- **`/hva-kan-jeg-lage`** forhåndsvelger innlogget brukers lagrede pantry.

## Konsekvenser

- Krever ny migrasjon kjørt mot prosjektet (pantry-kolonnen). Innlogget bruker får nå vedvarende
  preferanser som mater «hva kan jeg lage» (og senere oppskriftslisten).

## Revisjon (2026-06-11): automatisk lagring, ingen egen preferanseside

Etter tilbakemelding: ingen lagre-knapp og ingen duplisert preferanseside.
- **Auto-lagring der valgene gjøres:** pantry/ingredienspreferanser på «Hva kan jeg lage», filtre på
  «Oppskrifter». En **«Husk mine preferanser»**-bryter øverst i filtrene styrer om noe huskes; skrus
  den av, glemmes alt.
- **Innlogget:** synkes til Supabase (følger brukeren på tvers av enheter). **Ikke innlogget:**
  `localStorage` (enhetslokalt). Felles klient-hook `usePreferences` (debounced lagring).
- `/konto` har ikke lenger noe preferanse-skjema (kun innlogging/utlogging/sletting).
