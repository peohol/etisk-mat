import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense, type ReactNode } from "react";
import "./globals.css";
import { fontVariables } from "./fonts";
import { AppShell } from "@/components/AppShell";
import { NavigationLoader } from "@/components/NavigationLoader";
import { ThemeKeeper } from "@/components/ThemeKeeper";
import { NONCE_HEADER } from "@/lib/content-security-policy";
import { resolveSiteUrl } from "@/lib/site-url";
import { THEME_SCRIPT } from "@/lib/theme";

export const metadata: Metadata = {
  // Kanonisk grunn-URL for å løse relative OG/Twitter-bilde-URL-er (se lib/site-url.ts).
  metadataBase: new URL(resolveSiteUrl()),
  title: "Etisk mat",
  description:
    "Kildebelagte oppskrifter standardisert til norsk bokmål, med forklarbare skårer for helse, miljø, dyrevelferd, etikk og pris.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Nonce-en er ny for hver visning, så ingen sider kan bygges på forhånd.
  const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;
  return (
    // Skriptet setter `data-theme` før React starter, så <html> er med vilje ulik det tjeneren sendte.
    <html lang="nb" className={fontVariables} suppressHydrationWarning>
      <head>
        {/* Nettleseren skjuler nonce-en for React, så den ser alltid ulik ut. */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }}
        />
      </head>
      <body className="em-app">
        <ThemeKeeper />
        {/* Suspense kreves rundt useSearchParams; indikatoren rendres uansett kun på klienten. */}
        <Suspense fallback={null}>
          <NavigationLoader />
        </Suspense>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
