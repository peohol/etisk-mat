import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import "./globals.css";
import { fontVariables } from "./fonts";
import { AppShell } from "@/components/AppShell";
import { NavigationLoader } from "@/components/NavigationLoader";
import { ThemeKeeper } from "@/components/ThemeKeeper";
import { resolveSiteUrl } from "@/lib/site-url";
import { THEME_SCRIPT } from "@/lib/theme";

export const metadata: Metadata = {
  // Kanonisk grunn-URL for å løse relative OG/Twitter-bilde-URL-er (se lib/site-url.ts).
  metadataBase: new URL(resolveSiteUrl()),
  title: "Etisk mat",
  description:
    "Kildebelagte oppskrifter standardisert til norsk bokmål, med forklarbare skårer for helse, miljø, dyrevelferd, etikk og pris.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // Skriptet setter `data-theme` før React starter, så <html> er med vilje ulik det tjeneren sendte.
    <html lang="nb" className={fontVariables} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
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
