import type { Metadata } from "next";
import Link from "next/link";
import { loadRecipeSubmissions } from "@/lib/supabase/recipe-submission";
import { createRecipeSubmission } from "./actions";

export const metadata: Metadata = {
  title: "Ny oppskrift (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser admin-innboksen fra Supabase per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

const STATUS_BANNER: Record<string, { tone: string; text: string }> = {
  ok: {
    tone: "bg-green-50 text-green-800 border-green-200",
    text: "Oppskriften er lagt i innboksen. Pipelinen plukker den opp i et senere steg.",
  },
  empty: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Oppskriftsteksten var tom – ingenting ble lagret.",
  },
  invalid: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Noe i skjemaet var ugyldig (sjekk at kilde-URL er en gyldig adresse).",
  },
  nostore: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Supabase er ikke konfigurert i dette miljøet – innsendingen ble ikke lagret.",
  },
  error: {
    tone: "bg-red-50 text-red-800 border-red-200",
    text: "Klarte ikke å lagre innsendingen. Prøv igjen.",
  },
};

const STATUS_LABEL: Record<string, string> = {
  inbox: "I innboks",
  queued: "Sendt til pipeline",
  discarded: "Forkastet",
};

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString("nb-NO", { dateStyle: "short", timeStyle: "short" });
}

export default async function NewRecipePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const banner = status ? STATUS_BANNER[status] : undefined;
  const submissions = await loadRecipeSubmissions();

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-sm text-gray-500">
        <Link href="/admin" className="hover:underline">
          ← Admin
        </Link>
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-gray-900">Ny oppskrift</h1>
      <p className="mt-2 text-sm text-gray-600">
        Lim inn eller skriv en oppskrift i fritekst. Den lagres i pipeline-innboksen som en
        ubehandlet kandidat – ingen tolkning skjer her. Pipelinen (ekstraksjon, standardisering,
        kanonisering, skåring og review) kjøres i et eget steg.
      </p>

      {banner ? (
        <div className={`mt-6 rounded-md border px-4 py-3 text-sm ${banner.tone}`}>
          {banner.text}
        </div>
      ) : null}

      <form action={createRecipeSubmission} className="mt-6 space-y-4">
        <div>
          <label htmlFor="rawText" className="block text-sm font-medium text-gray-900">
            Oppskrift (fritekst) <span className="text-red-600">*</span>
          </label>
          <textarea
            id="rawText"
            name="rawText"
            required
            rows={14}
            placeholder={
              "Tittel\n\nIngredienser\n- 2 egg\n- 3 dl melk\n...\n\nFremgangsmåte\n1. ..."
            }
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 font-mono text-sm shadow-sm focus:border-gray-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="sourceTitle" className="block text-sm font-medium text-gray-900">
              Tittel/kilde (valgfri)
            </label>
            <input
              id="sourceTitle"
              name="sourceTitle"
              type="text"
              className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="sourceUrl" className="block text-sm font-medium text-gray-900">
              Kilde-URL (valgfri)
            </label>
            <input
              id="sourceUrl"
              name="sourceUrl"
              type="url"
              placeholder="https://…"
              className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="note" className="block text-sm font-medium text-gray-900">
            Notat (valgfri)
          </label>
          <input
            id="note"
            name="note"
            type="text"
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          className="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700"
        >
          Legg i innboks
        </button>
      </form>

      <section className="mt-10">
        <h2 className="text-lg font-semibold text-gray-900">Innboks ({submissions.length})</h2>
        {submissions.length === 0 ? (
          <p className="mt-3 text-sm text-gray-500">Ingen innsendte oppskrifter ennå.</p>
        ) : (
          <ul className="mt-3 divide-y divide-gray-200 rounded-md border border-gray-200">
            {submissions.map((submission) => {
              const preview = submission.rawText.replace(/\s+/g, " ").slice(0, 120);
              return (
                <li key={submission.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="font-medium text-gray-900">
                      {submission.sourceTitle ?? preview}
                    </span>
                    <span className="text-xs text-gray-400">
                      {STATUS_LABEL[submission.status] ?? submission.status} ·{" "}
                      {formatDate(submission.createdAt)}
                    </span>
                  </div>
                  {submission.sourceTitle ? (
                    <p className="mt-1 text-xs text-gray-500">{preview}…</p>
                  ) : null}
                  {submission.sourceUrl && /^https?:\/\//i.test(submission.sourceUrl) ? (
                    <a
                      href={submission.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-block text-xs text-gray-500 hover:underline"
                    >
                      {submission.sourceUrl}
                    </a>
                  ) : submission.sourceUrl ? (
                    <span className="mt-1 inline-block text-xs text-gray-500">
                      {submission.sourceUrl}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
