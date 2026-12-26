/**
 * Oppretting/sletting av den kortlivede testadmin-en (se miljo.ts) via Supabase Auth sitt
 * admin-API med service-nøkkelen. Brukes bare av oppsett/opprydding – aldri av selve testene.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isEphemeralAdminEmail } from "./miljo";

/** Rester eldre enn dette (krasjede kjøringer) ryddes bort ved neste oppsett. */
const STALE_AFTER_MS = 2 * 60 * 60 * 1000;

function adminClient(url: string, serviceRoleKey: string): SupabaseClient {
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Alle kortlivede testadmins (bare første side – brukerbasen er liten, og vi sletter fortløpende). */
async function listEphemeralUsers(client: SupabaseClient) {
  const { data, error } = await client.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw new Error(`Kunne ikke liste testbrukere: ${error.message}`);
  return data.users.filter((user) => isEphemeralAdminEmail(user.email));
}

/** Sletter testbrukerne og valgene de lagret (`user_preferences` ryddes ikke sammen med kontoen). */
async function deleteUsers(client: SupabaseClient, ids: string[]): Promise<void> {
  for (const id of ids) {
    const saved = await client.from("user_preferences").delete().eq("user_id", id);
    if (saved.error) {
      throw new Error(`Kunne ikke slette valgene til testbruker ${id}: ${saved.error.message}`);
    }
    const { error } = await client.auth.admin.deleteUser(id);
    if (error) throw new Error(`Kunne ikke slette testbruker ${id}: ${error.message}`);
  }
}

/** Oppretter testadmin-en (bekreftet, ingen e-post sendes) etter å ha ryddet rester. */
export async function createEphemeralAdmin(
  url: string,
  serviceRoleKey: string,
  email: string,
): Promise<void> {
  const client = adminClient(url, serviceRoleKey);
  const now = Date.now();
  const leftovers = (await listEphemeralUsers(client)).filter(
    (user) => user.email === email || now - Date.parse(user.created_at) > STALE_AFTER_MS,
  );
  await deleteUsers(
    client,
    leftovers.map((user) => user.id),
  );
  const { error } = await client.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw new Error(`Kunne ikke opprette kortlivet testadmin: ${error.message}`);
}

/** Sti som logger brukeren inn med et engangstoken, uten at det sendes e-post. */
export async function loginPath(
  access: { url: string; serviceRoleKey: string },
  email: string,
  next: string,
): Promise<string> {
  const { data, error } = await adminClient(
    access.url,
    access.serviceRoleKey,
  ).auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw new Error(`Kunne ikke lage innloggingstoken: ${error.message}`);
  const query = new URLSearchParams({
    token_hash: data.properties.hashed_token,
    type: "email",
    next,
  });
  return `/auth/confirm?${query}`;
}

/** Sletter testadmin-en igjen (idempotent – ingen feil om den allerede er borte). */
export async function deleteEphemeralAdmin(
  url: string,
  serviceRoleKey: string,
  email: string,
): Promise<void> {
  const client = adminClient(url, serviceRoleKey);
  const matches = (await listEphemeralUsers(client)).filter((user) => user.email === email);
  await deleteUsers(
    client,
    matches.map((user) => user.id),
  );
}
