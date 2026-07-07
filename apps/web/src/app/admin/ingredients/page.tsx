import type { Metadata } from "next";
import {
  canonicalIngredientsByCategory,
  loadPipelineAdminData,
  splitReviewQueue,
  type CanonicalCategoryGroup,
  type ReviewedDraftView,
} from "@/data/ingredient-review";
import { loadIngredientReviewDecisions } from "@/lib/supabase/ingredient-review";
import { Banner, EmptyState, Pill, PageHeader, Section } from "../_components/admin-ui";
import { FormBusyIndicator } from "../_components/FormBusyIndicator";
import { INGREDIENT_DECISION_LABEL } from "../_components/labels";
import type { PillTone } from "../_components/labels";
import { decideIngredient, undoDecision } from "./actions";

export const metadata: Metadata = {
  title: "Nye ingredienser (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser admins beslutninger fra Supabase per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

const STATUS_BANNER: Record<string, { tone: PillTone; text: string }> = {
  ok: { tone: "success", text: "Beslutningen er lagret." },
  undone: {
    tone: "neutral",
    text: "Beslutningen er angret – ingrediensen er tilbake i køen.",
  },
  nomatch: {
    tone: "warning",
    text: "Velg en ingrediens å slå sammen med før du trykker «Slå sammen».",
  },
  nostore: {
    tone: "warning",
    text: "Databasen er ikke tilgjengelig i dette miljøet – beslutningen ble ikke lagret.",
  },
  error: {
    tone: "danger",
    text: "Klarte ikke å lagre beslutningen. Prøv igjen.",
  },
};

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
  // Angrefrist (ADR 0152): ferdig vurderte vises i 24 timer (kan angres/justeres), deretter anses
  // vurderingen som konklusiv og raden forsvinner – ellers ville listen vokst uten grense.
  const { pending, decided } = splitReviewQueue(
    ingredientDrafts,
    decisions,
    new Date().toISOString(),
  );

  const nameById = new Map(
    groups.flatMap((group) => group.ingredients.map((i) => [i.id, i.canonicalName] as const)),
  );
  const banner = status ? STATUS_BANNER[status] : undefined;

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <PageHeader
        title="Nye ingredienser"
        lede="Nye ingredienser systemet har funnet, men ikke kjente igjen fra før. For hver av dem: godkjenn den som en ny ingrediens, slå den sammen med en du allerede har, eller avvis den."
      />

      {banner ? <Banner tone={banner.tone}>{banner.text}</Banner> : null}

      {!available ? (
        <Banner tone="neutral">
          Fant ikke oppgavekøen i dette miljøet, så det er ingenting å vise her ennå.
        </Banner>
      ) : (
        <>
          <Section title="Venter på deg" count={pending.length}>
            {pending.length === 0 ? (
              <EmptyState>Ingen ingredienser venter på deg. 🎉</EmptyState>
            ) : (
              <ul className="space-y-4">
                {pending.map((draft) => (
                  <li key={draft.id} className="em-card p-4">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-medium text-gray-900">{draft.canonicalName}</span>
                      <Pill>{draft.category}</Pill>
                    </div>
                    {draft.note ? (
                      <p className="mt-1 text-sm text-amber-700">{draft.note}</p>
                    ) : null}

                    <form
                      action={decideIngredient}
                      className="mt-3 flex flex-wrap items-center gap-2"
                    >
                      <input type="hidden" name="ingredientId" value={draft.id} />
                      <FormBusyIndicator />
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

          <Section
            title="Ferdig vurdert"
            count={decided.length}
            description="Vurderinger du har gjort det siste døgnet. I denne perioden kan du angre; etterpå regnes vurderingen som endelig, og raden forsvinner herfra."
          >
            {decided.length === 0 ? (
              <EmptyState>Ingen vurderinger det siste døgnet.</EmptyState>
            ) : (
              <ul className="em-card divide-y divide-gray-100">
                {decided.map((draft: ReviewedDraftView) => (
                  <li key={draft.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
                    <span className="font-medium text-gray-900">{draft.canonicalName}</span>
                    <Pill>
                      {INGREDIENT_DECISION_LABEL[draft.decision.decision] ??
                        draft.decision.decision}
                    </Pill>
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
                      <FormBusyIndicator />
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
