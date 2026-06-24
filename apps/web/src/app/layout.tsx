import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import "./globals.css";
import { AppShell } from "@/components/AppShell";
import { NavigationLoader } from "@/components/NavigationLoader";
import { StartGate } from "@/components/StartGate";
import { isCurrentUserAdmin } from "@/lib/supabase/admin-auth";

export const metadata: Metadata = {
  title: "Etisk mat",
  description:
    "Kildebelagte oppskrifter standardisert til norsk bokmål, med forklarbare skårer (under utvikling).",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Admin-status avgjøres på serveren og sendes til AppShell, som viser «Admin» under «Mine sider»
  // kun for admins. Auth-handlingene kaller revalidatePath("/", "layout"), så denne re-evalueres
  // ved inn-/utlogging og lenka dukker opp/forsvinner uten full nylasting. Selve /admin er gjerdet
  // inn server-side uansett (middleware + layout-vakt), så dette er ren navigasjonsbekvemmelighet.
  const isAdmin = await isCurrentUserAdmin();
  return (
    <html lang="nb">
      <body className="em-app">
        {/* Suspense kreves rundt useSearchParams; indikatoren rendres uansett kun på klienten. */}
        <Suspense fallback={null}>
          <NavigationLoader />
        </Suspense>
        <AppShell isAdmin={isAdmin}>{children}</AppShell>
        {/* Startside-gate: ligger sist/øverst og dekker siden til man har passert (trippelklikk). */}
        <StartGate />
      </body>
    </html>
  );
}
