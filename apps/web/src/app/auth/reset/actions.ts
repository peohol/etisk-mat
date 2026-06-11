"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";
import type { AuthFormState } from "@/app/konto/actions";

/** Oversetter kjente Supabase-feil ved passordbytte til norsk klartekst. */
function friendlyUpdateError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("password should be at least")) return "Passordet er for kort (minst 6 tegn).";
  if (m.includes("should be different")) return "Det nye passordet må være ulikt det gamle.";
  if (m.includes("rate limit")) return "For mange forsøk – vent litt og prøv igjen.";
  return "Klarte ikke å sette nytt passord. Be eventuelt om en ny lenke.";
}

/**
 * Setter nytt passord for den innloggede (recovery-)økten – siste steg i «glemt passord»-flyten.
 * Krever en gyldig økt fra recovery-lenken (etablert av /auth/reset-siden); uten økt vises en
 * forklarende feil i stedet for et stille mislykket bytte.
 */
export async function updatePassword(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const client = await createSupabaseAuthClient();
  if (!client) return { error: "Innlogging er ikke konfigurert i dette miljøet ennå." };

  const user = await getAuthenticatedUser();
  if (!user) {
    return { error: "Lenken er ugyldig eller utløpt. Be om en ny under «Glemt passord?»." };
  }

  const password = String(formData.get("password") ?? "");
  const passwordConfirm = String(formData.get("passwordConfirm") ?? "");
  if (!password) return { error: "Oppgi et nytt passord." };
  if (password !== passwordConfirm) return { error: "Passordene er ikke like." };

  const { error } = await client.auth.updateUser({ password });
  if (error) return { error: friendlyUpdateError(error.message) };

  revalidatePath("/", "layout");
  redirect("/konto?passordEndret=1");
}
