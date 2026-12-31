/**
 * Regler for innlogging med engangskode på e-post (ADR 0047, tillegg 2026-12-26). Ren logikk uten
 * next/*-avhengigheter, felles for innlogging og bekreftelse av kontosletting.
 */

/** Så lenge må man vente mellom hver kode. Supabase håndhever det samme på serveren. */
export const RESEND_WAIT_SECONDS = 60;

/** Så lenge husker nettleseren at en kode er sendt, når man bytter til e-posten og tilbake. */
export const CODE_REMEMBERED_MS = 10 * 60 * 1000;

/**
 * Antall sifre i koden, slik det er satt i Supabase (runbooken for innlogging). Brukes bare til å logge inn av seg
 * selv når koden er komplett. Er tallet feil, virker knappen fortsatt.
 */
const LOGIN_CODE_LENGTH = 8;

/**
 * Koden slik brukeren skrev eller limte den inn, uten mellomrom og bindestrek. Null hvis det ikke kan være en
 * kode. Lengden (6–10 siffer) velges i Supabase, så den er ikke låst her.
 */
export function normalizeLoginCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.replace(/[\s-]/g, "");
  return /^\d{6,10}$/.test(code) ? code : null;
}

/** Ble koden komplett med denne endringen? Et nytt mellomrom i samme kode teller ikke, så den sendes bare én gang. */
export function completesLoginCode(previous: string, current: string): boolean {
  const code = normalizeLoginCode(current);
  return code?.length === LOGIN_CODE_LENGTH && code !== normalizeLoginCode(previous);
}

/** Bare en grov sjekk mot skrivefeil. At adressen finnes, vises ved at koden kommer fram. */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

interface AuthErrorLike {
  code?: string | undefined;
  message: string;
}

/** Supabase sender ikke en ny kode ennå. Den forrige gjelder fortsatt, så man kan gå videre med den. */
export function isSendLimit(error: AuthErrorLike): boolean {
  return (
    error.code === "over_email_send_rate_limit" ||
    error.code === "over_request_rate_limit" ||
    /rate limit|security purposes/i.test(error.message)
  );
}

/** Kjente Supabase-feil på norsk, uten tekniske detaljer. */
export function friendlyAuthError(error: AuthErrorLike): string {
  if (isSendLimit(error)) return "For mange forsøk. Vent litt og prøv igjen.";
  switch (error.code) {
    case "otp_expired":
      return "Koden er feil eller utløpt. Bruk koden i den nyeste e-posten, eller be om en ny.";
    case "passkey_disabled":
      return "Passkey er ikke slått på ennå. Bruk kode på e-post.";
    case "webauthn_credential_not_found":
      return "Denne passkeyen hører ikke til noen konto her. Bruk kode på e-post.";
    case "webauthn_credential_exists":
      return "Denne enheten har alt en passkey for kontoen din.";
    case "too_many_passkeys":
      return "Du har lagret så mange passkeys som er tillatt. Slett en før du legger til en ny.";
    case "webauthn_challenge_not_found":
    case "webauthn_challenge_expired":
      return "Det tok for lang tid. Prøv igjen.";
    case "webauthn_verification_failed":
      return "Passkeyen ble ikke godtatt. Prøv igjen, eller bruk kode på e-post.";
    case "email_address_invalid":
    case "validation_failed":
      return "E-postadressen ser ikke riktig ut.";
    default:
      return "Noe gikk galt. Prøv igjen.";
  }
}
