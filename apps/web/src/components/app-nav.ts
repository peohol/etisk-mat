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

/** Etiketten på «Mine sider»-gruppa. */
export const MY_PAGES_LABEL = "Mine sider";

/** Etiketten på admin-gruppa (egen nedtrekksmeny, kun for innloggede admins). */
export const ADMIN_LABEL = "Admin";

/**
 * Admin-flatens seksjoner (ADR 0152) – ÉN kilde delt av admin-menyen (AdminNav) og «Admin»-
 * nedtrekket i hovedmenyen, så de aldri spriker. `badge` sier hvilket oppgavetall (fra
 * /api/admin/oppgaver) som ev. vises som rød indikator på punktet.
 */
export const ADMIN_NAV_ITEMS: readonly (NavLeaf & {
  badge?: "ingredientReview" | "gaps" | "questions";
})[] = [
  { href: "/admin", label: "Oversikt", icon: "gear" },
  { href: "/admin/recipes/new", label: "Ny oppskrift", icon: "plus" },
  {
    href: "/admin/ingredients",
    label: "Nye ingredienser",
    icon: "ingredient",
    badge: "ingredientReview",
  },
  { href: "/admin/gaps", label: "Oppskrifter og data", icon: "missing", badge: "gaps" },
  { href: "/admin/sporsmal", label: "Spørsmål til deg", icon: "help", badge: "questions" },
  { href: "/admin/sources", label: "Kilder", icon: "sourced" },
];

/** Oppgavetallene slik API-et leverer dem (speiler `AdminTaskCounts` i datalaget). */
export interface AdminTaskCountsView {
  ingredientReview: number;
  gaps: number;
  questions: number;
  total: number;
}

export const EMPTY_ADMIN_TASK_COUNTS: AdminTaskCountsView = {
  ingredientReview: 0,
  gaps: 0,
  questions: 0,
  total: 0,
};

/** Tallindikatoren for et admin-menypunkt (0 = ingen indikator). Ren funksjon. */
export function badgeCountForHref(href: string, counts: AdminTaskCountsView): number {
  const item = ADMIN_NAV_ITEMS.find((candidate) => candidate.href === href);
  if (!item?.badge) return 0;
  return counts[item.badge] ?? 0;
}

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

/**
 * Bygger navet ut fra om den innloggede brukeren er admin. For admins legges en EGEN «Admin»-gruppe
 * (tannhjul) til på slutten, med de samme punktene som admin-menyen (ADR 0152) – og et samlet
 * oppgavetall som rød indikator på selve knappen (rendres av AppShell). For alle andre returneres
 * grunnnavet uendret (Admin-gruppen finnes ikke i markup-en de får).
 *
 * Selve /admin-flaten er uansett gjerdet inn server-side (middleware + layout-vakt + action-vakt),
 * så dette punktet er ren navigasjonsbekvemmelighet – ikke en sikkerhetsmekanisme.
 */
export function buildNav(isAdmin: boolean): NavItem[] {
  if (!isAdmin) return BASE_NAV;
  return [
    ...BASE_NAV,
    {
      kind: "group",
      label: ADMIN_LABEL,
      icon: "gear",
      match: (p) => p.startsWith("/admin"),
      items: ADMIN_NAV_ITEMS.map(({ href, label, icon }) => ({ href, label, icon })),
    },
  ];
}

/** Er denne stien akkurat denne undersiden (eller en underside av den)? */
export function leafActive(path: string, href: string): boolean {
  return path === href || path.startsWith(`${href}/`);
}
