import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { loadPipelineAdminData, statusNextAction } from "@/data/pipeline-admin";

export const metadata: Metadata = {
  title: "Oppskriftspipeline (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leses fra data/pipeline/ på byggetidspunktet (ADR 0059). Read-only foreløpig.
export const dynamic = "force-static";

function StatusBadge({ status }: { status: string }) {
  const tone =
    status === "rejected"
      ? "bg-red-100 text-red-800"
      : status === "needs_review"
        ? "bg-amber-100 text-amber-800"
        : status === "published"
          ? "bg-green-100 text-green-800"
          : "bg-gray-100 text-gray-700";
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${tone}`}>{status}</span>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export default function AdminPipelinePage() {
  const { available, inbox, candidates, ingredientDrafts } = loadPipelineAdminData();

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <p className="text-sm text-gray-500">
        <Link href="/admin" className="hover:underline">
          ← Admin
        </Link>
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-gray-900">Oppskriftspipeline</h1>
      <p className="mt-2 text-sm text-gray-600">
        Kandidater i innboksen og under prosessering, og ingredienser pipelinen har opprettet som
        kan trenge review. Read-only foreløpig – godkjenning/redigering via UI kommer (ADR 0059).
      </p>

      {!available ? (
        <p className="mt-8 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
          Fant ikke pipeline-køen (data/pipeline) i dette miljøet.
        </p>
      ) : (
        <>
          <Section title={`Innboks – ubehandlet (${inbox.length})`}>
            {inbox.length === 0 ? (
              <p className="text-sm text-gray-600">Ingen ubehandlede innboks-elementer.</p>
            ) : (
              <ul className="space-y-2">
                {inbox.map((item) => (
                  <li key={item.fileName} className="rounded-lg border border-gray-200 p-3">
                    <span className="font-medium text-gray-900">
                      {item.sourceTitle ?? item.fileName}
                    </span>
                    <p className="mt-1 break-all text-xs text-gray-500">{item.sourceUrl}</p>
                    <p className="mt-1 text-sm text-gray-600">
                      Kilde: {item.sourceRecordId} – venter på «pnpm pipeline start»
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title={`Kandidater (${candidates.length})`}>
            {candidates.length === 0 ? (
              <p className="text-sm text-gray-600">Ingen kandidater i køen.</p>
            ) : (
              <ul className="space-y-3">
                {candidates.map((candidate) => (
                  <li key={candidate.id} className="rounded-lg border border-gray-200 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium text-gray-900">
                        {candidate.sourceTitle ?? candidate.recipeId ?? candidate.id}
                      </span>
                      <StatusBadge status={candidate.status} />
                    </div>
                    <p className="mt-1 break-all text-xs text-gray-500">{candidate.sourceUrl}</p>
                    <p className="mt-1 text-sm text-gray-600">Neste: {statusNextAction(candidate.status)}</p>
                    {candidate.coverage ? (
                      <p className="mt-1 text-sm text-gray-700">
                        Ernæringsdekning: {candidate.coverage.covered}/{candidate.coverage.total}
                        {candidate.coverage.gaps.length > 0 ? (
                          <span className="text-gray-500"> – mangler: {candidate.coverage.gaps.join(", ")}</span>
                        ) : null}
                      </p>
                    ) : null}
                    {candidate.lastError ? (
                      <p className="mt-1 text-sm text-red-700">Feil: {candidate.lastError}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title={`Ingrediens-reviewkø (${ingredientDrafts.length})`}>
            <p className="mb-3 text-sm text-gray-600">
              Nye kanoniske ingredienser pipelinen har opprettet (ikke matchet mot et eksisterende
              korpus). Godkjenn, slå sammen eller avvis i{" "}
              <Link href="/admin/ingredients" className="font-medium text-gray-900 hover:underline">
                ingrediens-reviewkøen
              </Link>
              .
            </p>
            {ingredientDrafts.length === 0 ? (
              <p className="text-sm text-gray-600">Ingen nye ingrediens-utkast.</p>
            ) : (
              <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                {ingredientDrafts.map((draft) => (
                  <li key={draft.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 p-3">
                    <span className="font-medium text-gray-900">{draft.canonicalName}</span>
                    <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                      {draft.category}
                    </span>
                    <span className="text-xs text-gray-400">{draft.id}</span>
                    {draft.note ? (
                      <span className="w-full text-sm text-amber-700">{draft.note}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </main>
  );
}
