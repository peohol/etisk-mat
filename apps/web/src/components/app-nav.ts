// Navigasjonsdata for AppShell (toppnav på desktop, bunnfaner på mobil). Skilt ut fra selve
// shell-komponenten så strukturen kan enhetstestes uten å rendre React, og slik at nye punkter
// legges til ett sted. Holdes fri for React/next-import (ren data + rene funksjoner).
//
// Noen punkter er grupper: knappen fører ingensteds selv, men avdekker undersider i en
// nedtrekksmeny (desktop) eller en oppsprett-meny (mobil).

import type { IconName } from "@etisk-mat/ui";

export type NavLeaf = { href: string; label: string; icon: IconName };
export type NavLink = {
  kind: "link";
  href: string;
  label: string;
  icon: IconName;
  match: (path: string) => boolean;
};
export type NavGroup = {
  kind: "group";
  label: string;
  /** Kortere etikett for den smale mobil-fanen (faller tilbake til `label`). */
  mobileLabel?: string;
  icon: IconName;
  match: (path: string) => boolean;
  items: NavLeaf[];
};
export type NavItem = NavLink | NavGroup;

/** Etiketten på «Mine sider»-gruppa – Admin-lenken henges under denne for innloggede admins. */
export const MY_PAGES_LABEL = "Mine sider";

/** Grunnnavet (likt for alle). Admin-punktet legges på i `buildNav` når brukeren er admin. */
export const BASE_NAV: NavItem[] = [
  { kind: "link", href: "/", label: "Forside", icon: "home", match: (p) => p === "/" },
  {
    kind: "group",
    label: "Utforsk",
    icon: "search",
    match: (p) =>
      p.startsWith("/oppskrifter") ||
      p.startsWith("/ingredienser") ||
      p.startsWith("/hva-kan-jeg-lage"),
    items: [
      { href: "/oppskrifter", label: "Oppskrifter", icon: "book" },
      { href: "/ingredienser", label: "Ingredienser", icon: "ingredient" },
      { href: "/hva-kan-jeg-lage", label: "Hva kan jeg lage?", icon: "search" },
    ],
  },
  {
    kind: "group",
    label: "Metode og kilder",
    mobileLabel: "Metode",
    icon: "monitor",
    match: (p) => p.startsWith("/metode") || p.startsWith("/kilder"),
    items: [
      { href: "/metode", label: "Metode", icon: "monitor" },
      { href: "/kilder", label: "Kilder", icon: "sourced" },
    ],
  },
  {
    kind: "group",
    label: MY_PAGES_LABEL,
    icon: "user",
    match: (p) =>
      p.startsWith("/konto") ||
      p.startsWith("/favoritter") ||
      p.startsWith("/brukervurderinger") ||
      p.startsWith("/allergener") ||
      p.startsWith("/handleliste"),
    items: [
      { href: "/konto", label: "Konto", icon: "user" },
      { href: "/favoritter", label: "Favoritter", icon: "heart" },
      { href: "/brukervurderinger", label: "Brukervurderinger", icon: "star" },
      { href: "/allergener", label: "Allergener", icon: "ban" },
      { href: "/handleliste", label: "Handleliste", icon: "cart" },
    ],
  },
];

/** «Admin»-undersiden som legges nærmest menyknappen under «Mine sider» – kun for innloggede admins. */
export const ADMIN_LEAF: NavLeaf = { href: "/admin", label: "Admin", icon: "gear" };

/**
 * Bygger navet ut fra om den innloggede brukeren er admin. For admins legges «Admin» (tannhjul)
 * nærmest menyknappen under «Mine sider», og gruppa framstår som aktiv også på /admin-sider. For alle
 * andre returneres grunnnavet uendret (Admin-punktet finnes ikke i markup-en de får).
 *
 * Plassering: «Admin» legges FØRST i DOM-rekkefølgen. Menyene følger konvensjonen «viktigst først» –
 * på desktop ligger nedtrekket under knappen, så først = øverst (nærmest knappen); på mobil ligger
 * oppsprett-menyen over fanen med `column-reverse`, så først = nederst (nærmest knappen). Slik havner
 * «Admin» nærmest menyknappen i begge layout.
 *
 * Selve /admin-flaten er uansett gjerdet inn server-side (middleware + layout-vakt + action-vakt),
 * så dette punktet er ren navigasjonsbekvemmelighet – ikke en sikkerhetsmekanisme.
 */
export function buildNav(isAdmin: boolean): NavItem[] {
  if (!isAdmin) return BASE_NAV;
  return BASE_NAV.map((item) => {
    if (item.kind !== "group" || item.label !== MY_PAGES_LABEL) return item;
    const baseMatch = item.match;
    return {
      ...item,
      match: (p: string) => baseMatch(p) || p.startsWith("/admin"),
      items: [ADMIN_LEAF, ...item.items],
    };
  });
}

/** Er denne stien akkurat denne undersiden (eller en underside av den)? */
export function leafActive(path: string, href: string): boolean {
  return path === href || path.startsWith(`${href}/`);
}
