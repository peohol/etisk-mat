import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  QR_LOGIN_SECONDS,
  createQrLogin,
  hashQrSecret,
  type NewQrLogin,
} from "@/lib/auth/qr-login";

/** Lagringen bak innlogging med QR-kode (`qr_login_requests`). Hver forespørsel kan bare avgjøres og hentes én gang. */

const TABLE = "qr_login_requests";
/** Alle kan be om en QR-kode, så antallet samtidige er begrenset. */
const MAX_OPEN = 200;

const now = () => new Date().toISOString();

function check(error: { message: string } | null, action: string): void {
  if (error) throw new Error(`Innlogging med QR-kode (${action}) feilet: ${error.message}`);
}

/** Null når det alt venter for mange. */
export async function openQrLogin(
  client: SupabaseClient,
  device: string,
): Promise<NewQrLogin | null> {
  const cleanup = await client.from(TABLE).delete().lt("expires_at", now());
  check(cleanup.error, "rydding");
  const { count, error } = await client.from(TABLE).select("id", { count: "exact", head: true });
  check(error, "telling");
  if ((count ?? 0) >= MAX_OPEN) return null;

  const login = createQrLogin();
  const inserted = await client.from(TABLE).insert({
    approve_hash: hashQrSecret(login.approveSecret),
    poll_hash: hashQrSecret(login.pollSecret),
    confirm_number: login.confirmNumber,
    choices: login.choices,
    device,
    expires_at: new Date(Date.now() + QR_LOGIN_SECONDS * 1000).toISOString(),
  });
  check(inserted.error, "oppretting");
  return login;
}

/** Det mobilen viser før godkjenning. Null når forespørselen er avgjort, utløpt eller ukjent. */
export async function findOpenQrLogin(
  client: SupabaseClient,
  approveSecret: string,
): Promise<{ device: string; choices: number[] } | null> {
  const { data, error } = await client
    .from(TABLE)
    .select("device, choices")
    .eq("approve_hash", hashQrSecret(approveSecret))
    .eq("status", "pending")
    .gt("expires_at", now())
    .maybeSingle<{ device: string; choices: number[] }>();
  check(error, "oppslag");
  return data;
}

/**
 * Avgjør forespørselen for brukeren på mobilen. Feil tall avslår den, så ingen kan prøve seg fram. Null når den ikke
 * lenger er åpen.
 */
export async function decideQrLogin(
  client: SupabaseClient,
  approveSecret: string,
  userId: string,
  chosenNumber: number | null,
): Promise<"approved" | "denied" | null> {
  const update = (values: { status: string; user_id?: string }) =>
    client
      .from(TABLE)
      .update(values)
      .eq("approve_hash", hashQrSecret(approveSecret))
      .eq("status", "pending")
      .gt("expires_at", now());

  if (chosenNumber !== null) {
    const approved = await update({ status: "approved", user_id: userId })
      .eq("confirm_number", chosenNumber)
      .select("id");
    check(approved.error, "godkjenning");
    if (approved.data?.length) return "approved";
  }
  const denied = await update({ status: "denied" }).select("id");
  check(denied.error, "avslag");
  return denied.data?.length ? "denied" : null;
}

export type QrLoginState =
  { status: "approved"; userId: string } | { status: "pending" | "denied" | "expired" };

/**
 * PC-ens spørsmål om det er godkjent. En godkjenning slettes idet den hentes, så den bare virker én gang. Begge
 * hemmelighetene må høre til samme forespørsel: åpnes en ny QR-kode i en annen fane, er den gamle utløpt.
 */
export async function claimQrLogin(
  client: SupabaseClient,
  approveSecret: string,
  pollSecret: string,
): Promise<QrLoginState> {
  const hashes = {
    approve_hash: hashQrSecret(approveSecret),
    poll_hash: hashQrSecret(pollSecret),
  };
  const claimed = await client
    .from(TABLE)
    .delete()
    .match(hashes)
    .eq("status", "approved")
    .gt("expires_at", now())
    .select("user_id");
  check(claimed.error, "henting");
  const userId = (claimed.data as { user_id: string }[] | null)?.[0]?.user_id;
  if (userId) return { status: "approved", userId };

  const { data, error } = await client
    .from(TABLE)
    .select("status")
    .match(hashes)
    .gt("expires_at", now())
    .maybeSingle<{ status: string }>();
  check(error, "status");
  if (!data) return { status: "expired" };
  return { status: data.status === "denied" ? "denied" : "pending" };
}
