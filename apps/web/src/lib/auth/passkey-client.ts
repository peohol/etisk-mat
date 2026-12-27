import { WebAuthnError, browserSupportsWebAuthn } from "@simplewebauthn/browser";

export { browserSupportsWebAuthn };

/** Null når brukeren selv avbrøt. Da er det ikke noe å melde. */
export function passkeyCeremonyError(error: unknown): string | null {
  if (error instanceof WebAuthnError) {
    if (error.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") {
      return "Denne enheten har alt en passkey for kontoen din.";
    }
  }
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "AbortError") return null;
  return "Enheten klarte ikke å bruke passkey. Prøv igjen, eller bruk kode på e-post.";
}
