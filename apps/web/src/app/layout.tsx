import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "Etisk Mat",
  description:
    "Kildebelagte oppskrifter standardisert til norsk bokmål, med forklarbare skårer (under utvikling).",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="nb">
      <body className="em-app">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
