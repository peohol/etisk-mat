import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Etisk Mat",
  description:
    "Kildebelagte oppskrifter standardisert til norsk bokmål, med forklarbare skårer (under utvikling).",
};

const navItems = [
  { href: "/", label: "Forside" },
  { href: "/recipes", label: "Oppskrifter" },
  { href: "/ingredients", label: "Ingredienser" },
  { href: "/methodology", label: "Metode" },
  { href: "/about", label: "Om" },
];

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="nb">
      <body className="min-h-screen bg-white text-gray-900 antialiased">
        <div className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">
          MVP under utvikling – alle skårer er <strong>eksempeldata</strong>, ikke reelle vurderinger.
        </div>

        <header className="border-b border-gray-100">
          <nav className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
            <Link href="/" className="text-lg font-semibold">
              Etisk Mat
            </Link>
            <ul className="flex flex-wrap gap-4 text-sm">
              {navItems.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="text-gray-600 hover:text-gray-900">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </header>

        <main className="mx-auto max-w-5xl px-4 py-10">{children}</main>

        <footer className="border-t border-gray-100">
          <div className="mx-auto max-w-5xl px-4 py-6 text-sm text-gray-500">
            <p>
              Ingen oppskrift eller vurdering publiseres uten kilde. Skårer skal være versjonerte og
              forklarbare.
            </p>
            <p className="mt-1">Denne tidlige versjonen bruker eksempeldata.</p>
            <p className="mt-1 flex flex-wrap gap-x-4">
              <Link href="/admin/sources" className="text-gray-400 hover:text-gray-600">
                Kildevurdering (dev)
              </Link>
              <Link
                href="/admin/matvaretabellen-import"
                className="text-gray-400 hover:text-gray-600"
              >
                Matvaretabellen-testimport (dev)
              </Link>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
