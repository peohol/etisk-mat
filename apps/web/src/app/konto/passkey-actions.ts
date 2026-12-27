"use server";

import { revalidatePath } from "next/cache";
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/browser";
import type { VerifyPasskeyAuthenticationParams } from "@supabase/supabase-js";
import { NOT_CONFIGURED, type AuthResult } from "@/lib/auth/auth-result";
import { finishLogin } from "@/lib/auth/finish-login";
import { friendlyAuthError } from "@/lib/auth/login-code";
import { createSupabaseAuthClient } from "@/lib/supabase/server";

/*
 * Passkeys (WebAuthn). Supabase lager og kontrollerer utfordringene og lagrer den offentlige nøkkelen. Nettleseren
 * gjør bare selve signeringen, så økten settes på serveren som ved de andre innloggingsmåtene.
 */

/** Samme JSON etter WebAuthn-standarden, men de to bibliotekene beskriver den med ulike typer. */
type Credential = VerifyPasskeyAuthenticationParams["credential"];

type Challenge<Options> = { challengeId: string; options: Options } | { error: string };

export async function startPasskeyLogin(): Promise<
  Challenge<PublicKeyCredentialRequestOptionsJSON>
> {
  const client = await createSupabaseAuthClient();
  if (!client) return { error: NOT_CONFIGURED.error! };
  const { data, error } = await client.auth.passkey.startAuthentication();
  if (error) return { error: friendlyAuthError(error) };
  return {
    challengeId: data.challenge_id,
    options: data.options as PublicKeyCredentialRequestOptionsJSON,
  };
}

export async function finishPasskeyLogin(
  challengeId: string,
  credential: AuthenticationResponseJSON,
  next?: string,
): Promise<AuthResult> {
  const client = await createSupabaseAuthClient();
  if (!client) return NOT_CONFIGURED;
  const { error } = await client.auth.passkey.verifyAuthentication({
    challengeId,
    credential: credential as Credential,
  });
  if (error) return { error: friendlyAuthError(error) };
  return finishLogin(next);
}

export async function startPasskeyRegistration(): Promise<
  Challenge<PublicKeyCredentialCreationOptionsJSON>
> {
  const client = await createSupabaseAuthClient();
  if (!client) return { error: NOT_CONFIGURED.error! };
  const { data, error } = await client.auth.passkey.startRegistration();
  if (error) return { error: friendlyAuthError(error) };
  return {
    challengeId: data.challenge_id,
    options: data.options as PublicKeyCredentialCreationOptionsJSON,
  };
}

export async function finishPasskeyRegistration(
  challengeId: string,
  credential: RegistrationResponseJSON,
): Promise<AuthResult> {
  const client = await createSupabaseAuthClient();
  if (!client) return NOT_CONFIGURED;
  const { error } = await client.auth.passkey.verifyRegistration({
    challengeId,
    credential: credential as Credential,
  });
  if (error) return { error: friendlyAuthError(error) };
  revalidatePath("/konto");
  return {};
}

/** Supabase sletter bare passkeys som hører til den innloggede brukeren. */
export async function deletePasskey(passkeyId: string): Promise<AuthResult> {
  const client = await createSupabaseAuthClient();
  if (!client) return NOT_CONFIGURED;
  const { error } = await client.auth.passkey.delete({ passkeyId });
  if (error) return { error: friendlyAuthError(error) };
  revalidatePath("/konto");
  return {};
}
