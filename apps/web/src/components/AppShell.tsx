"use client";

import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BrandMark, Icon } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";

const NAV: { href: string; label: string; icon: IconName; match: (path: string) => boolean }[] = [
  { href: "/", label: "Forside", icon: "home", match: (p) => p === "/" },
  { href: "/oppskrifter", label: "Oppskrifter", icon: "list", match: (p) => p.startsWith("/oppskrifter") },
  {
    href: "/hva-kan-jeg-lage",
    label: "Hva kan jeg lage?",
    icon: "search",
    match: (p) => p.startsWith("/hva-kan-jeg-lage"),
  },
  {
    href: "/ingredienser",
    label: "Ingredienser",
    icon: "ingredient",
    match: (p) => p.startsWith("/ingredienser"),
  },
  { href: "/metode", label: "Metode", icon: "method", match: (p) => p.startsWith("/metode") || p.startsWith("/kilder") },
  { href: "/konto", label: "Konto", icon: "user", match: (p) => p.startsWith("/konto") },
];

function activeLabel(path: string): string {
  const item = [...NAV].reverse().find((nav) => nav.match(path));
  return item?.label ?? "Etisk mat";
}

function SearchBox({ heightDesktop }: { heightDesktop?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Samlet søkeside med både oppskrifter og ingredienser.
    if (q.trim()) router.push(`/sok?q=${encodeURIComponent(q.trim())}`);
  };
  return (
    <form onSubmit={submit} className="em-search" style={heightDesktop ? { height: 40 } : undefined}>
      <Icon name="search" size={17} />
      <input
        value={q}
        onChange={(event) => setQ(event.target.value)}
        placeholder="Søk oppskrift eller ingrediens …"
        aria-label="Søk"
      />
      {q ? (
        <button
          type="button"
          className="em-sheet__close"
          style={{ width: 24, height: 24 }}
          onClick={() => setQ("")}
          aria-label="Tøm søk"
        >
          <Icon name="close" size={13} />
        </button>
      ) : null}
    </form>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";

  // Veiledet matlaging er en fokus-modus uten nettsted-chrome.
  if (pathname.endsWith("/cook")) {
    return <>{children}</>;
  }

  return (
    <div className="em-shell">
      <div className="emd-databanner">
        <Icon name="info" size={13} /> Tidlig versjon — alle skårer er&nbsp;<b>eksempeldata</b>, ikke
        reelle vurderinger.
      </div>

      {/* Desktop: topp-nav */}
      <header className="emd-topbar">
        <div className="emd-topbar__inner">
          <Link href="/" className="emd-brand">
            <span className="emd-brand__mark">
              <BrandMark size={28.5} />
            </span>
            <span className="emd-brand__name">Etisk mat</span>
          </Link>
          <nav className="emd-nav">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.match(pathname)}
                aria-label={item.label}
              >
                <Icon name={item.icon} size={15} />
                <span className="emd-nav__label">{item.label}</span>
              </Link>
            ))}
          </nav>
          <div className="emd-topbar__search">
            <SearchBox heightDesktop />
          </div>
        </div>
      </header>

      {/* Mobil: topbar */}
      <div className="em-mtopbar">
        <Link href="/" className="em-mtopbar__mark" aria-label="Etisk mat – forside">
          <BrandMark size={26} />
        </Link>
        <Link href="/" className="em-mtopbar__title">
          {activeLabel(pathname)}
        </Link>
      </div>

      <main className="em-main">{children}</main>

      {/* Mobil: bunnfaner */}
      <nav className="em-tabbar">
        {NAV.map((item) => (
          <Link key={item.href} href={item.href} className="em-tab" aria-current={item.match(pathname)}>
            <Icon name={item.icon} size={21} strokeWidth={item.match(pathname) ? 2 : 1.7} />
            <span>{item.label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
