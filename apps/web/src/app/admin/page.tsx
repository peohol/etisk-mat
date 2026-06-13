import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Admin – Etisk mat",
  robots: { index: false, follow: false },
};

const TOOLS = [
  {
    href: "/admin/ingredients",
    title: "Ingrediens-reviewkø",
    description:
      "Godkjenn nye ingredienser, slå dem sammen med eksisterende, eller avvis – lagres i Supabase.",
  },
  {
    href: "/admin/pipeline",
    title: "Oppskriftspipeline",
    description:
      "Oversikt over kandidater i innboksen og under prosessering (read-only).",
  },
  {
    href: "/admin/matvaretabellen-import",
    title: "Matvaretabellen-import (dev)",
    description: "Kontrollert nærings­korpus: importerte ingredienser, bevis og publiseringsgater.",
  },
  {
    href: "/admin/sources",
    title: "Kilderegister",
    description: "Vurderte kilder med godkjenningsstatus, tillatt bruk og dimensjoner.",
  },
];

export default function AdminLandingPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold text-gray-900">Admin</h1>
      <p className="mt-2 text-sm text-gray-600">
        Interne verktøy for kuratering av plattformen. Ikke lenket fra appen; nås kun via adressen.
      </p>
      <ul className="mt-6 space-y-3">
        {TOOLS.map((tool) => (
          <li key={tool.href}>
            <Link
              href={tool.href}
              className="block rounded-lg border border-gray-200 p-4 transition hover:border-gray-400 hover:bg-gray-50"
            >
              <span className="font-medium text-gray-900">{tool.title}</span>
              <span className="mt-1 block text-sm text-gray-600">{tool.description}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
