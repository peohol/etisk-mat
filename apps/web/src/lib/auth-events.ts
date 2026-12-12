/**
 * Klient-event som signaliserer at innloggings-/øktstatusen kan ha endret seg (inn-/utlogging eller
 * kontosletting). AppShell lytter på dette og henter admin-status på nytt, slik at «Admin»-menyvalget
 * dukker opp/forsvinner UMIDDELBART – uten full nylasting. Sendes fra /konto via AuthChangeBeacon.
 *
 * Egen konstant (ikke en streng to steder) så avsender og mottaker aldri kommer ut av sync.
 */
export const AUTH_CHANGED_EVENT = "em:auth-changed";
// kontrolltest
