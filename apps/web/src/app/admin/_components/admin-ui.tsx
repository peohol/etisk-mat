import type { ReactNode } from "react";
import Link from "next/link";
import type { PillTone } from "./labels";

/**
 * Delte presentasjons-primitiver for admin-flatene. Mål: én rolig, konsistent stil på tvers av
 * alle sider (overskrift, seksjoner, varselbokser, merkelapper, tomtilstander) så admin møter det
 * samme språket overalt – ikke åtte ulike håndlagde varianter. Alle er server-trygge (ren
 * presentasjon, ingen klient-tilstand).
 */

const PILL_TONE: Record<PillTone, string> = {
  neutral: "bg-gray-100 text-gray-700",
  info: "bg-blue-100 text-blue-900",
  success: "bg-green-100 text-green-900",
  warning: "bg-amber-100 text-amber-900",
  danger: "bg-red-100 text-red-900",
};

/** Liten merkelapp – for status, kategori eller antall. */
export function Pill({ tone = "neutral", children }: { tone?: PillTone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${PILL_TONE[tone]}`}
    >
      {children}
    </span>
  );
}

/** Tilbake-lenke øverst på en underside. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 text-sm text-gray-500 transition hover:text-gray-800"
    >
      <span aria-hidden="true">←</span> {children}
    </Link>
  );
}

/** Sidetittel med valgfri ledetekst og statusmerke ved siden av tittelen. */
export function PageHeader({
  title,
  lede,
  status,
}: {
  title: string;
  lede?: ReactNode;
  status?: { label: string; tone: PillTone };
}) {
  return (
    <header className="mt-3">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold text-gray-900">{title}</h1>
        {status ? <Pill tone={status.tone}>{status.label}</Pill> : null}
      </div>
      {lede ? <p className="mt-2 max-w-2xl text-sm text-gray-600">{lede}</p> : null}
    </header>
  );
}

const BANNER_TONE: Record<PillTone, string> = {
  neutral: "border-gray-200 bg-gray-50 text-gray-700",
  info: "border-blue-200 bg-blue-50 text-blue-800",
  success: "border-green-200 bg-green-50 text-green-800",
  warning: "border-amber-200 bg-amber-50 text-amber-800",
  danger: "border-red-200 bg-red-50 text-red-800",
};

/** Tilbakemelding etter en handling (lagret, feil, ikke konfigurert …). */
export function Banner({ tone = "neutral", children }: { tone?: PillTone; children: ReactNode }) {
  return (
    <p className={`mt-4 rounded-lg border p-3 text-sm ${BANNER_TONE[tone]}`}>{children}</p>
  );
}

/** En seksjon med overskrift, valgfritt antall og valgfri forklaring. */
export function Section({
  title,
  count,
  description,
  children,
}: {
  title: string;
  count?: number;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mt-8">
      <div className="flex items-center gap-2">
        <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
        {count !== undefined ? <Pill>{count}</Pill> : null}
      </div>
      {description ? <p className="mt-1 text-sm text-gray-600">{description}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Vennlig tomtilstand – brukes når en liste er tom. */
export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
      {children}
    </p>
  );
}
