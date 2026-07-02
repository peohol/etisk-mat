import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import "./globals.css";
import { AppShell } from "@/components/AppShell";
import { NavigationLoader } from "@/components/NavigationLoader";
import { StartGate } from "@/components/StartGate";
import { resolveSiteUrl } from "@/lib/site-url";

export const metadata: Metadata = {
  // Kanonisk grunn-URL for å løse relative OG/Twitter-bilde-URL-er (se lib/site-url.ts).
  metadataBase: new URL(resolveSiteUrl()),
  title: "Etisk mat",
  description:
    "Kildebelagte oppskrifter standardisert til norsk bokmål, med forklarbare skårer (under utvikling).",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="nb">
      <body className="em-app">
        {/* Suspense kreves rundt useSearchParams; indikatoren rendres uansett kun på klienten. */}
        <Suspense fallback={null}>
          <NavigationLoader />
        </Suspense>
        <AppShell>{children}</AppShell>
        {/* Startside-gate: ligger sist/øverst og dekker siden til man har passert (trippelklikk). */}
        <StartGate />
      </body>
    </html>
  );
}
