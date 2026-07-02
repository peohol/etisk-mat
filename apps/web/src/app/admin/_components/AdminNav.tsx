"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ADMIN_NAV_ITEMS,
  badgeCountForHref,
  EMPTY_ADMIN_TASK_COUNTS,
  type AdminTaskCountsView,
} from "@/components/app-nav";

/**
 * Vedvarende admin-navigasjon (ADR 0152). Ligger fast (sticky) under hovedmenyen når man scroller,
 * og viser små, røde tallindikatorer for seksjonene som har oppgaver som venter på admin (hentet fra
 * /api/admin/oppgaver). Punktene deles med «Admin»-nedtrekket i hovedmenyen (app-nav.ts).
 */

/** Sann når `pathname` ligger under `href` (eksakt for forsiden, prefiks for undersider). */
function matches(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Finn det mest spesifikke (lengste) lenke-treffet for gjeldende sti, slik at ikke både
 * «Oversikt» og en underside markeres som aktive samtidig.
 */
function activeHref(pathname: string): string | undefined {
  return ADMIN_NAV_ITEMS.map((item) => item.href)
    .filter((href) => matches(pathname, href))
    .sort((a, b) => b.length - a.length)[0];
}

export function AdminNav() {
  const pathname = usePathname() ?? "";
  const current = activeHref(pathname);
  const [counts, setCounts] = useState<AdminTaskCountsView>(EMPTY_ADMIN_TASK_COUNTS);

  // Hent oppgavetallene ved oppstart og ved hver navigasjon i admin-flaten, så indikatorene følger
  // med når admin godkjenner/avviser ting. Feiler stille – tallene er pynt, ikke funksjon.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/oppgaver", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { counts?: AdminTaskCountsView } | null) => {
        if (json?.counts) setCounts(json.counts);
      })
      .catch(() => {
        /* indikatorer er valgfrie */
      });
    return () => controller.abort();
  }, [pathname]);

  return (
    <nav className="emd-adminnav border-b border-gray-200 bg-white/80 backdrop-blur">
      <div className="flex w-full items-center gap-1 overflow-x-auto px-4 py-2 [justify-content:safe_center]">
        {ADMIN_NAV_ITEMS.map((item) => {
          const active = item.href === current;
          const badge = badgeCountForHref(item.href, counts);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`relative shrink-0 rounded-full px-3 py-1.5 text-sm font-medium transition ${
                active
                  ? "bg-gray-900 text-white"
                  : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
              }`}
            >
              {item.label}
              {badge > 0 ? (
                <span
                  className="em-navbadge"
                  aria-label={`${badge} oppgave${badge === 1 ? "" : "r"} venter`}
                >
                  {badge > 99 ? "99+" : badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
