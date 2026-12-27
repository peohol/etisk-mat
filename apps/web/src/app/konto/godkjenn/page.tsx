import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { findOpenQrLogin } from "@/lib/supabase/qr-login-store";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { ApproveDevice } from "./ApproveDevice";

export const metadata: Metadata = {
  title: "Logg inn på en annen enhet",
  robots: { index: false },
  // Adressen inneholder en engangshemmelighet.
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

/** Hit kommer mobilen fra QR-koden på PC-en. Bare en innlogget bruker kan godkjenne. */
export default async function GodkjennPage({
  searchParams,
}: {
  searchParams: Promise<{ k?: string | string[] }>;
}) {
  const { k } = await searchParams;
  const secret = typeof k === "string" ? k : "";
  const user = await getAuthenticatedUser();
  if (!user) {
    const here = `/konto/godkjenn?k=${encodeURIComponent(secret)}`;
    redirect(`/konto?neste=${encodeURIComponent(here)}`);
  }
  const client = createSupabaseAdminClient();
  const request = client && secret ? await findOpenQrLogin(client, secret) : null;

  return (
    <div className="emd-page" style={{ maxWidth: 576 }}>
      <div className="em-card em-card--pad">
        <h1 className="em-display" style={{ fontSize: 21, marginBottom: 12 }}>
          Logg inn på en annen enhet
        </h1>
        {request ? (
          <ApproveDevice
            secret={secret}
            email={user.email}
            device={request.device}
            choices={request.choices}
          />
        ) : (
          <p style={{ fontSize: 14.5, margin: 0, lineHeight: 1.5 }}>
            QR-koden er utløpt eller alt brukt. Lag en ny på PC-en og skann den.
          </p>
        )}
      </div>
    </div>
  );
}
