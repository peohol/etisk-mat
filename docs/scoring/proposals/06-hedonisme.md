# Forslag: Hedonismeskår `hedonism@0.1.0`

> **Status:** FORKASTET (repo-eier, ADR 0036). Nytelse/hedonisme skal ikke skåres av plattformen –
> smak er subjektivt, og brukervurderinger taler for seg selv (kun registrerte brukere, én vurdering
> per bruker per oppskrift; bygges når database/auth finnes). Dimensjonen er fjernet fra domenet,
> skåringspakken, UI og DB-skjemaet. Beholdes som historikk.

## Mål og forbehold

Hedonisme (opplevd nytelse) behandles som en **eksperimentell** skår med tydelig merking av lav
reliabilitet. Den skal **ikke** ha samme normative tyngde som helse eller miljø, og skal alltid bære en
egen `confidence` og en synlig advarsel om at skåren er personlig og befolkningsstøyete.

## Foreslått førsteutkast (kombineres på oppskriftsnivå)

- Smaksbalanse: fett, salt, sødme, syre, bitterhet, umami
- Teksturkontrast
- Aroma-/krydderkompleksitet
- Maillard/browning-potensial
- Temperaturkontrast og friskhet
- Historiske brukervurderinger og favorittmønstre (når slike finnes)

Skala `[1, 100]`, men med eksplisitt lav-confidence-merking.

## Åpne spørsmål til repo-eier

1. **Skal hedonisme i det hele tatt skåres i v1**, eller bare defineres og utsettes til vi har
   brukervurderingsdata?
2. Hvis ja: er du komfortabel med at den merkes **eksperimentell** og holdes utenfor etikkskåren?
3. Skal historiske brukervurderinger veie tungt så snart de finnes, eller skal komposisjon dominere?

## Hva implementering krever (etter godkjenning)

- ADR + `hedonism@0.1.0` i `versions.ts`, med obligatorisk lav-confidence-merking.
- Funksjon i `@etisk-mat/scoring` som tydelig skiller komposisjonssignal fra (fremtidige) brukerdata.
