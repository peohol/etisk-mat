import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import "./globals.css";
import "./layoutverksted/variants.css";
import { fontVariables } from "./fonts";
import { AppShell } from "@/components/AppShell";
import { NavigationLoader } from "@/components/NavigationLoader";
import { FRAME_BOOT_SCRIPT } from "./layoutverksted/frame-boot";
import { resolveSiteUrl } from "@/lib/site-url";

export const metadata: Metadata = {
  // Kanonisk grunn-URL for å løse relative OG/Twitter-bilde-URL-er (se lib/site-url.ts).
  metadataBase: new URL(resolveSiteUrl()),
  title: "Etisk mat",
  description:
    "Kildebelagte oppskrifter standardisert til norsk bokmål, med forklarbare skårer for helse, miljø, dyrevelferd, etikk og pris.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="nb" className={fontVariables} suppressHydrationWarning>
      <head>
        {/* Lar layoutverkstedet legge på layouten før siden tegnes. Uten virkning utenfor verkstedets rammer. */}
        <script dangerouslySetInnerHTML={{ __html: FRAME_BOOT_SCRIPT }} />
      </head>
      <body className="em-app">
        {/* Suspense kreves rundt useSearchParams; indikatoren rendres uansett kun på klienten. */}
        <Suspense fallback={null}>
          <NavigationLoader />
        </Suspense>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
