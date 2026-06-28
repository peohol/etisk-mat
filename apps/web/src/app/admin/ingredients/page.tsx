import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  canonicalIngredientsByCategory,
  loadPipelineAdminData,
  splitReviewQueue,
  type CanonicalCategoryGroup,
  type ReviewedDraftView,
} from "@/data/ingredient-review";
import { loadIngredientReviewDecisions } from "@/lib/supabase/ingredient-review";
import { decideIngredient, undoDecision } from "./actions";

export const metadata: Metadata = {
  title: "Ingrediens-reviewkø (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser admins beslutninger fra Supabase per forespørsel (ADR 0066) – kan ikke være statisk.
export const dynamic = "force-dynamic";

const DECISION_LABEL: Record<string, string> = {
  approved_new: "Godkjent som ny",
  matched_existing: "Slått sammen",
  rejected: "Avvist",
};

const STATUS_BANNER: Record<string, { tone: string; text: string }> = {
  ok: { tone: "bg-green-50 text-green-800 border-green-200", text: "Beslutningen er lagret." },
  undone: {
    tone: "bg-gray-50 text-gray-700 border-gray-200",
    text: "Beslutningen er angret – utkastet er tilbake i køen.",
  },
  nomatch: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Velg en ingrediens å slå sammen med før du trykker «Slå sammen».",
  },
  nostore: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Supabase er ikke konfigurert i dette miljøet – beslutningen ble ikke lagret.",
  },
  error: {
    tone: "bg-red-50 text-red-800 border-red-200",
    text: "Klarte ikke å lagre beslutningen. Prøv igjen.",
  },
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Nedtrekk med alle kanoniske ingredienser gruppert (optgroup) etter kategori. */
function MatchSelect({ groups, name }: { groups: CanonicalCategoryGroup[]; name: string }) {
  return (
    <select
      name={name}
      defaultValue=""
      className="rounded border border-gray-300 px-2 py-1 text-sm"
      aria-label="Velg eksisterende ingrediens å slå sammen med"
    >
      <option value="">– velg ingrediens –</option>
      {groups.map((group) => (
        <optgroup key={group.category} label={group.category}>
          {group.ingredients.map((ingredient) => (
            <option key={ingredient.id} value={ingredient.id}>
              {ingredient.canonicalName}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

export default async function AdminIngredientReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const { available, ingredientDrafts } = loadPipelineAdminData();
  const decisions = await loadIngredientReviewDecisions();
  const groups = canonicalIngredientsByCategory();
  const { pending, decided } = splitReviewQueue(ingredientDrafts, decisions);

  const nameById = new Map(
    groups.flatMap((group) => group.ingredients.map((i) => [i.id, i.canonicalName] as const)),
  );
  const banner = status ? STATUS_BANNER[status] : undefined;

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <p className="text-sm text-gray-500">
        <Link href="/admin" className="hover:underline">
          ← Admin
        </Link>
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-gray-900">Ingrediens-reviewkø</h1>
      <p className="mt-2 text-sm text-gray-600">
        Nye ingredienser pipelinen har opprettet (create_new), som ikke ble matchet mot korpuset.
        Godkjenn som ny, slå sammen med en eksisterende ingrediens, eller avvis. Beslutningene
        lagres i Supabase – ingen filredigering. («Supabase som fasit, filer som innboks», ADR
        0066.)
      </p>

      {banner ? (
        <p className={`mt-4 rounded-lg border p-3 text-sm ${banner.tone}`}>{banner.text}</p>
      ) : null}

      {!available ? (
        <p className="mt-8 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
          Fant ikke pipeline-køen (data/pipeline) i dette miljøet.
        </p>
      ) : (
        <>
          <Section title={`Venter på review (${pending.length})`}>
            {pending.length === 0 ? (
              <p className="text-sm text-gray-600">Ingen ingredienser venter på review. 🎉</p>
            ) : (
              <ul className="space-y-4">
                {pending.map((draft) => (
                  <li key={draft.id} className="rounded-lg border border-gray-200 p-4">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-medium text-gray-900">{draft.canonicalName}</span>
                      <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                        {draft.category}
                      </span>
                      <span className="text-xs text-gray-400">{draft.id}</span>
                    </div>
                    {draft.note ? (
                      <p className="mt-1 text-sm text-amber-700">{draft.note}</p>
                    ) : null}

                    <form
                      action={decideIngredient}
                      className="mt-3 flex flex-wrap items-center gap-2"
                    >
                      <input type="hidden" name="ingredientId" value={draft.id} />
                      <button
                        type="submit"
                        name="decision"
                        value="approved_new"
                        className="rounded bg-green-600 px-3 py-1 text-sm font-medium text-white hover:bg-green-700"
                      >
                        Godkjenn som ny
                      </button>
                      <span className="mx-1 text-gray-300">|</span>
                      <MatchSelect groups={groups} name="matchedIngredientId" />
                      <button
                        type="submit"
                        name="decision"
                        value="matched_existing"
                        className="rounded border border-gray-300 px-3 py-1 text-sm font-medium text-gray-800 hover:bg-gray-50"
                      >
                        Slå sammen
                      </button>
                      <span className="mx-1 text-gray-300">|</span>
                      <button
                        type="submit"
                        name="decision"
                        value="rejected"
                        className="rounded border border-red-300 px-3 py-1 text-sm font-medium text-red-700 hover:bg-red-50"
                      >
                        Avvis
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title={`Vurdert (${decided.length})`}>
            {decided.length === 0 ? (
              <p className="text-sm text-gray-600">Ingen beslutninger ennå.</p>
            ) : (
              <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                {decided.map((draft: ReviewedDraftView) => (
                  <li key={draft.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
                    <span className="font-medium text-gray-900">{draft.canonicalName}</span>
                    <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-700">
                      {DECISION_LABEL[draft.decision.decision] ?? draft.decision.decision}
                    </span>
                    {draft.decision.matchedIngredientId ? (
                      <span className="text-sm text-gray-600">
                        →{" "}
                        {nameById.get(draft.decision.matchedIngredientId) ??
                          draft.decision.matchedIngredientId}
                      </span>
                    ) : null}
                    {draft.decision.notes ? (
                      <span className="w-full text-sm text-gray-500">{draft.decision.notes}</span>
                    ) : null}
                    <form action={undoDecision} className="ml-auto">
                      <input type="hidden" name="ingredientId" value={draft.id} />
                      <button
                        type="submit"
                        className="text-xs text-gray-500 hover:text-gray-800 hover:underline"
                      >
                        Angre
                      </button>
                    </form>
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
