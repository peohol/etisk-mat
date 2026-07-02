"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * Vedvarende admin-navigasjon. Gjør at admin kan hoppe mellom verktøyene uten å gå tilbake til
 * forsiden hver gang – og gir alle admin-sidene den samme rammen. Lenkene følger en naturlig
 * arbeidsflyt: oversikt → legg inn → behandle → register → publiserte → finpuss.
 */

interface NavItem {
  href: string;
  label: string;
}

const ITEMS: NavItem[] = [
  { href: "/admin", label: "Oversikt" },
  { href: "/admin/recipes/new", label: "Ny oppskrift" },
  { href: "/admin/pipeline", label: "Pipeline" },
  { href: "/admin/ingredients", label: "Ingrediens-review" },
  { href: "/admin/gaps", label: "Mangler" },
  { href: "/admin/gap-fill", label: "Forslag" },
  { href: "/admin/ingredient-registry", label: "Ingrediensregister" },
  { href: "/admin/recipes", label: "Oppskrifter" },
  { href: "/admin/substitutions", label: "Substitusjoner" },
  { href: "/admin/data-borrow", label: "Datalån" },
  { href: "/admin/welfare-source", label: "Kildedyr" },
  { href: "/admin/sources", label: "Kilder" },
];

/** Sann når `pathname` ligger under `href` (eksakt for forsiden, prefiks for undersider). */
function matches(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Finn det mest spesifikke (lengste) lenke-treffet for gjeldende sti. Uten dette ville både
 * «Oppskrifter» (/admin/recipes) og «Ny oppskrift» (/admin/recipes/new) markeres som aktive på
 * /admin/recipes/new.
 */
function activeHref(pathname: string): string | undefined {
  return ITEMS.map((item) => item.href)
    .filter((href) => matches(pathname, href))
    .sort((a, b) => b.length - a.length)[0];
}

export function AdminNav() {
  const pathname = usePathname() ?? "";
  const current = activeHref(pathname);
  return (
    <nav className="border-b border-gray-200 bg-white/80 backdrop-blur">
      <div className="flex w-full items-center gap-1 overflow-x-auto px-4 py-2 [justify-content:safe_center]">
        {ITEMS.map((item) => {
          const active = item.href === current;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium transition ${
                active
                  ? "bg-gray-900 text-white"
                  : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
