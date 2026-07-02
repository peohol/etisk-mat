import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import "./globals.css";
import { AppShell } from "@/components/AppShell";
import { NavigationLoader } from "@/components/NavigationLoader";
import { StartGate } from "@/components/StartGate";

// Vercel setter `VERCEL_PROJECT_PRODUCTION_URL` til prod-domenet (custom eller *.vercel.app) og
// `VERCEL_URL` til gjeldende deployment – ingen manuell miljøvariabel trengs. Lokalt uten Vercel
// faller vi tilbake til localhost (kun brukt til å løse relative OG/Twitter-bilde-URL-er).
const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
const siteUrl = vercelHost ? `https://${vercelHost}` : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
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
