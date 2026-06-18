import type { Metadata } from "next";
import Link from "next/link";
import {
  completionStatusLabel,
  loadIncompleteIngredients,
  type CompletionStatus,
} from "@/data/ingredient-completions";

export const metadata: Metadata = {
  title: "Ufullstendige ingredienser (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser fil-køen per forespørsel (admin-verktøy, lokal flyt) – ikke statisk.
export const dynamic = "force-dynamic";

const STATUS_TONE: Record<CompletionStatus, string> = {
  mal_mangler: "bg-gray-100 text-gray-600",
  til_vurdering: "bg-amber-100 text-amber-800",
  beslutning_lagret: "bg-blue-100 text-blue-800",
  realisert: "bg-green-100 text-green-800",
};

export default function IncompleteIngredientsPage() {
  const { available, items } = loadIncompleteIngredients();

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-sm text-gray-500">
        <Link href="/admin" className="hover:underline">
          ← Admin
        </Link>
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-gray-900">Ufullstendige ingredienser</h1>
      <p className="mt-2 text-sm text-gray-600">
        Ingredienser med en tom side (mangler næringsdata) som holder oppskrifter tilbake (ADR
        0098/0099). Velg en for å fylle inn data, velge en Matvaretabellen-kandidat, eller merke felt
        «ikke mulig å fylle ut». Beslutningen lagres i fil-køen; realiseringen kjøres med
        <code className="mx-1 rounded bg-gray-100 px-1 py-0.5 text-xs">pnpm pipeline complete-ingredients --ingredient &lt;id&gt; --apply</code>.
      </p>

      {!available ? (
        <p className="mt-8 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
          Fant ikke pipeline-køen (data/pipeline) i dette miljøet.
        </p>
      ) : items.length === 0 ? (
        <p className="mt-8 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
          Ingen ufullstendige ingredienser i køen. 🎉
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-gray-100 rounded-lg border border-gray-200">
          {items.map((item) => (
            <li key={item.ingredientId} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-4">
              <Link
                href={`/admin/ingredienser/${item.ingredientId}`}
                className="font-medium text-gray-900 hover:underline"
              >
                {item.name}
              </Link>
              <span className="text-xs text-gray-400">{item.ingredientId}</span>
              <span className={`rounded px-2 py-0.5 text-xs ${STATUS_TONE[item.status]}`}>
                {completionStatusLabel(item.status)}
              </span>
              {item.missingFieldCount !== undefined ? (
                <span className="text-xs text-gray-500">{item.missingFieldCount} manglende felt</span>
              ) : null}
              <Link
                href={`/admin/ingredienser/${item.ingredientId}`}
                className="ml-auto text-sm text-blue-700 hover:underline"
              >
                Vurder →
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
