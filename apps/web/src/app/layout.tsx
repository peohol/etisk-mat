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
      <body className="em-app em-sitebody">
        <div className="em-databanner">
          MVP under utvikling – alle skårer er&nbsp;<strong>eksempeldata</strong>, ikke reelle
          vurderinger.
        </div>

        <header className="em-sitenav">
          <nav className="em-sitenav__inner">
            <Link href="/" className="em-sitenav__brand">
              Etisk Mat
            </Link>
            <ul className="em-sitenav__links">
              {navItems.map((item) => (
                <li key={item.href}>
                  <Link href={item.href}>{item.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        </header>

        <main className="em-sitemain">{children}</main>

        <footer className="em-sitefoot">
          <div className="em-sitefoot__inner">
            <p>
              Ingen oppskrift eller vurdering publiseres uten kilde. Skårer skal være versjonerte og
              forklarbare.
            </p>
            <p>Denne tidlige versjonen bruker eksempeldata.</p>
            <p style={{ display: "flex", flexWrap: "wrap", columnGap: 16 }}>
              <Link href="/admin/sources">Kildevurdering (dev)</Link>
              <Link href="/admin/matvaretabellen-import">Matvaretabellen-testimport (dev)</Link>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
