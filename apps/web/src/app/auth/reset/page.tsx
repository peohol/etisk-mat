import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CaveatBox } from "@etisk-mat/ui";
import { getAuthenticatedUser, isSupabaseAuthConfigured } from "@/lib/supabase/server";
import { ResetPasswordForm } from "./ResetPasswordForm";

export const metadata: Metadata = {
  title: "Sett nytt passord – Etisk mat",
};

// Recovery-økten leses fra cookies per forespørsel – siden kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

/**
 * Landingsside for «glemt passord»-flyten. Recovery-økten er allerede etablert av /auth/callback
 * (kodeveksling MÅ skje i en route handler/server action – cookies er skrivebeskyttet i server
 * components), så her vises kun skjemaet. Hvis Supabase-allowlisten likevel sender koden direkte
 * hit (`?code=…`), videresendes den til /auth/callback for veksling. Uten gyldig økt vises en
 * forklaring i stedet for skjemaet.
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const { code } = await searchParams;
  if (code) {
    redirect(`/auth/callback?code=${encodeURIComponent(code)}&next=/auth/reset`);
  }

  const configured = isSupabaseAuthConfigured();
  const user = configured ? await getAuthenticatedUser() : null;

  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">Sett nytt passord</h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 560 }}>
            Velg et nytt passord for kontoen din. Du blir værende innlogget etterpå.
          </p>
        </div>
      </div>

      <div style={{ maxWidth: 420, display: "flex", flexDirection: "column", gap: 18 }}>
        {!configured ? (
          <CaveatBox warn>
            Innlogging er ikke konfigurert i dette miljøet ennå (mangler SUPABASE_URL /
            SUPABASE_ANON_KEY).
          </CaveatBox>
        ) : user ? (
          <div className="em-card em-card--pad">
            <ResetPasswordForm />
          </div>
        ) : (
          <CaveatBox warn icon="alert">
            Lenken er ugyldig eller utløpt. Gå til{" "}
            <Link href="/konto" style={{ color: "var(--em-data-ink)" }}>
              Min konto
            </Link>{" "}
            og be om en ny under «Glemt passord?».
          </CaveatBox>
        )}
      </div>
    </div>
  );
}
