"use server";

import { cookies, headers } from "next/headers";
import { NOT_CONFIGURED, type AuthResult } from "@/lib/auth/auth-result";
import { finishLogin } from "@/lib/auth/finish-login";
import { friendlyAuthError } from "@/lib/auth/login-code";
import { QR_LOGIN_SECONDS, describeDevice } from "@/lib/auth/qr-login";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { claimQrLogin, decideQrLogin, openQrLogin } from "@/lib/supabase/qr-login-store";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";

/** Hemmeligheten bare denne nettleseren har. Uten den kan ikke innloggingen hentes, selv med et bilde av QR-koden. */
const POLL_COOKIE = "etisk-mat-qr";
const COOKIE_PATH = "/konto";

const FAILED = { error: "Noe gikk galt. Prøv igjen, eller bruk kode på e-post." };

export interface QrLoginView {
  /** Går i QR-koden. */
  approveSecret: string;
  confirmNumber: number;
}

/** PC-en ber om en QR-kode. */
export async function startQrLogin(): Promise<QrLoginView | { error: string }> {
  const client = createSupabaseAdminClient();
  if (!client) return { error: NOT_CONFIGURED.error! };
  try {
    const login = await openQrLogin(client, describeDevice((await headers()).get("user-agent")));
    if (!login) return { error: "Det er stor pågang akkurat nå. Bruk kode på e-post." };
    (await cookies()).set(POLL_COOKIE, login.pollSecret, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: COOKIE_PATH,
      maxAge: QR_LOGIN_SECONDS,
    });
    return {
      approveSecret: login.approveSecret,
      confirmNumber: login.confirmNumber,
    };
  } catch (error) {
    console.error(error);
    return FAILED;
  }
}

/** PC-en spør om mobilen har godkjent. Er det gjort, får PC-en sin egen økt, og serveren sender den videre. */
export async function pollQrLogin(
  approveSecret: string,
  next?: string,
): Promise<{ status: "pending" | "denied" | "expired" } | { error: string }> {
  const cookieStore = await cookies();
  const secret = cookieStore.get(POLL_COOKIE)?.value;
  if (!secret) return { status: "expired" };
  const admin = createSupabaseAdminClient();
  const client = await createSupabaseAuthClient();
  if (!admin || !client) return { error: NOT_CONFIGURED.error! };
  try {
    const state = await claimQrLogin(admin, approveSecret, secret);
    if (state.status !== "approved") return { status: state.status };

    const { data: found, error: userError } = await admin.auth.admin.getUserById(state.userId);
    if (userError || !found.user.email) return FAILED;
    // Et engangstoken som brukes med en gang. Det sendes ingen e-post.
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: found.user.email,
    });
    if (linkError) return FAILED;
    const { error } = await client.auth.verifyOtp({
      type: "magiclink",
      token_hash: link.properties.hashed_token,
    });
    if (error) return { error: friendlyAuthError(error) };
  } catch (error) {
    console.error(error);
    return FAILED;
  }
  cookieStore.delete({ name: POLL_COOKIE, path: COOKIE_PATH });
  return finishLogin(next);
}

/** Svaret fra mobilen: tallet brukeren ser på PC-en, eller null for å avslå. */
export async function answerQrLogin(
  approveSecret: string,
  chosenNumber: number | null,
): Promise<AuthResult & { outcome?: "approved" | "denied" }> {
  const user = await getAuthenticatedUser();
  if (!user) return { error: "Du er ikke logget inn." };
  const client = createSupabaseAdminClient();
  if (!client) return NOT_CONFIGURED;
  try {
    const outcome = await decideQrLogin(client, approveSecret, user.id, chosenNumber);
    return outcome
      ? { outcome }
      : { error: "QR-koden er utløpt eller alt brukt. Lag en ny på PC-en." };
  } catch (error) {
    console.error(error);
    return FAILED;
  }
}
