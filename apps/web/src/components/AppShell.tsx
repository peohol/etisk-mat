"use client";

import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Icon } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";
import { BreathingLogo } from "./BreathingLogo";
import { startNavigationLoading } from "./NavigationLoader";

/* Toppnav (desktop) og bunnfaner (mobil). Noen punkter er grupper: knappen fører ingensteds selv,
   men avdekker undersider i en nedtrekksmeny (desktop, ved hover/fokus) eller en oppsprett-meny
   (mobil, ved trykk). */

type NavLeaf = { href: string; label: string };
type NavLink = {
  kind: "link";
  href: string;
  label: string;
  icon: IconName;
  match: (path: string) => boolean;
};
type NavGroup = {
  kind: "group";
  label: string;
  /** Kortere etikett for den smale mobil-fanen (faller tilbake til `label`). */
  mobileLabel?: string;
  icon: IconName;
  match: (path: string) => boolean;
  items: NavLeaf[];
};
type NavItem = NavLink | NavGroup;

const NAV: NavItem[] = [
  { kind: "link", href: "/", label: "Forside", icon: "home", match: (p) => p === "/" },
  {
    kind: "group",
    label: "Utforsk",
    icon: "search",
    match: (p) => p.startsWith("/oppskrifter") || p.startsWith("/ingredienser"),
    items: [
      { href: "/oppskrifter", label: "Oppskrifter" },
      { href: "/ingredienser", label: "Ingredienser" },
    ],
  },
  {
    kind: "group",
    label: "Planlegg",
    icon: "list",
    match: (p) =>
      p.startsWith("/hva-kan-jeg-lage") || p.startsWith("/handleliste") || p.startsWith("/favoritter"),
    items: [
      { href: "/hva-kan-jeg-lage", label: "Hva kan jeg lage?" },
      { href: "/handleliste", label: "Handleliste" },
      { href: "/favoritter", label: "Favoritter" },
    ],
  },
  {
    kind: "group",
    label: "Metode og kilder",
    mobileLabel: "Metode",
    icon: "monitor",
    match: (p) => p.startsWith("/metode") || p.startsWith("/kilder"),
    items: [
      { href: "/metode", label: "Metode" },
      { href: "/kilder", label: "Kilder" },
    ],
  },
  { kind: "link", href: "/konto", label: "Konto", icon: "user", match: (p) => p.startsWith("/konto") },
];

/** Er denne stien akkurat denne undersiden (eller en underside av den)? */
function leafActive(path: string, href: string): boolean {
  return path === href || path.startsWith(`${href}/`);
}

/** Tittel for mobil-toppbaren: mest spesifikke treff (underside foran gruppe). */
function activeLabel(path: string): string {
  for (const item of NAV) {
    if (item.kind === "group") {
      const leaf = item.items.find((l) => leafActive(path, l.href));
      if (leaf) return leaf.label;
    } else if (item.match(path)) {
      return item.label;
    }
  }
  return "Etisk mat";
}

function SearchBox({ heightDesktop }: { heightDesktop?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const query = q.trim();
    if (!query) return;
    // Samlet søkeside med både oppskrifter og ingredienser. Hopp over hvis vi allerede står på
    // nøyaktig samme søk – da skjer ingen ny lasting, og indikatoren ville blitt hengende.
    const target = `/sok?q=${encodeURIComponent(query)}`;
    if (target === window.location.pathname + window.location.search) return;
    startNavigationLoading(); // søket navigerer programmatisk, ikke via en <a>
    router.push(target);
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

/**
 * Én desktop-nedtrekksknapp. Avdekkes ved hover (mus), Enter (tastatur) og trykk (touch);
 * lukkes når man velger en underside, forlater gruppa med musa, trykker Esc, eller flytter fokus
 * ut. Synligheten styres KUN av `open` (klassen `is-open`) – ingen CSS-hover som kan henge etter et
 * klikk. Alle gruppene rendres gjennom denne komponenten, så de oppfører seg likt (og nye grupper
 * arver oppførselen automatisk).
 */
function DesktopNavGroup({
  item,
  pathname,
  open,
  onOpen,
  onClose,
}: {
  item: NavGroup;
  pathname: string;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  return (
    <div
      className="emd-navgroup"
      onMouseEnter={onOpen}
      onMouseLeave={onClose}
      onBlur={(event) => {
        // Lukk når fokus forlater hele gruppa (tastatur: tab ut av menyen).
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <button
        type="button"
        className="emd-navtrigger"
        data-active={item.match(pathname)}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => (open ? onClose() : onOpen())}
      >
        <Icon name={item.icon} size={15} />
        <span className="emd-nav__label">{item.label}</span>
        <Icon name="chevronDown" size={13} />
      </button>
      <div className={`emd-navmenu${open ? " is-open" : ""}`} role="menu">
        {item.items.map((leaf) => (
          <Link
            key={leaf.href}
            href={leaf.href}
            role="menuitem"
            data-active={leafActive(pathname, leaf.href)}
            onClick={onClose}
          >
            {leaf.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  // ÉN åpen gruppe (etikett) for hele navet. Både desktop-nedtrekket og mobil-oppsprett styres av
  // denne ene tilstanden, så alle dropdown-knapper oppfører seg likt: de avdekkes ved hover/trykk og
  // lukkes deterministisk når man velger en underside (ingen CSS-hover som «henger» etterpå).
  const [openGroup, setOpenGroup] = useState<string | null>(null);

  // Lukk åpen gruppe ved navigasjon (gjelder begge layout).
  useEffect(() => {
    setOpenGroup(null);
  }, [pathname]);

  // Veiledet matlaging er en fokus-modus uten nettsted-chrome.
  if (pathname.endsWith("/cook")) {
    return <>{children}</>;
  }

  const openItems = NAV.find(
    (item): item is NavGroup => item.kind === "group" && item.label === openGroup,
  );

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
              <BreathingLogo size={34} tone="clay" calm respectReducedMotion />
            </span>
            <span className="emd-brand__name">Etisk mat</span>
          </Link>
          <nav className="emd-nav">
            {NAV.map((item) =>
              item.kind === "link" ? (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={item.match(pathname)}
                  aria-label={item.label}
                >
                  <Icon name={item.icon} size={15} />
                  <span className="emd-nav__label">{item.label}</span>
                </Link>
              ) : (
                <DesktopNavGroup
                  key={item.label}
                  item={item}
                  pathname={pathname}
                  open={openGroup === item.label}
                  onOpen={() => setOpenGroup(item.label)}
                  onClose={() => setOpenGroup(null)}
                />
              ),
            )}
          </nav>
          <div className="emd-topbar__search">
            <SearchBox heightDesktop />
          </div>
        </div>
      </header>

      {/* Mobil: topbar */}
      <div className="em-mtopbar">
        <Link href="/" className="em-mtopbar__mark" aria-label="Etisk mat – forside">
          <BreathingLogo size={30} tone="clay" calm respectReducedMotion />
        </Link>
        <Link href="/" className="em-mtopbar__title">
          {activeLabel(pathname)}
        </Link>
      </div>

      <main className="em-main">{children}</main>

      {/* Mobil: bunnfaner (grupper åpner en oppsprett-meny). Bakteppet ligger UTENFOR fanelinja, så
          fanene selv forblir trykkbare mens menyen er åpen. */}
      {openItems ? (
        <div className="em-tabbackdrop" aria-hidden="true" onClick={() => setOpenGroup(null)} />
      ) : null}
      <nav className="em-tabbar">
        {openItems ? (
          <div className="em-tabmenu" role="menu">
            {openItems.items.map((leaf) => (
              <Link
                key={leaf.href}
                href={leaf.href}
                role="menuitem"
                data-active={leafActive(pathname, leaf.href)}
                onClick={() => setOpenGroup(null)}
              >
                {leaf.label}
              </Link>
            ))}
          </div>
        ) : null}
        {NAV.map((item) =>
          item.kind === "link" ? (
            <Link
              key={item.href}
              href={item.href}
              className="em-tab"
              aria-current={item.match(pathname)}
            >
              <Icon name={item.icon} size={21} strokeWidth={item.match(pathname) ? 2 : 1.7} />
              <span>{item.label}</span>
            </Link>
          ) : (
            <button
              key={item.label}
              type="button"
              className="em-tab"
              aria-current={item.match(pathname)}
              aria-haspopup="true"
              aria-expanded={openGroup === item.label}
              onClick={() => setOpenGroup(openGroup === item.label ? null : item.label)}
            >
              <Icon name={item.icon} size={21} strokeWidth={item.match(pathname) ? 2 : 1.7} />
              <span>{item.mobileLabel ?? item.label}</span>
            </button>
          ),
        )}
      </nav>
    </div>
  );
}
