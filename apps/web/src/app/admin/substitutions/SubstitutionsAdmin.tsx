"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { foldDiacritics } from "@etisk-mat/domain";
import { saveSubstitution, deleteSubstitution } from "./actions";

/** En ingredienslinje i en oppskrift (vanlig navn + posisjon). */
export interface AdminLine {
  position: number;
  name: string;
}

/** En lagret substitusjon for en linje (alternativene som vanlige navn). */
export interface AdminExistingSub {
  id: string;
  position: number;
  alternatives: string[];
  rationale?: string;
}

export interface AdminRecipe {
  id: string;
  title: string;
  lines: AdminLine[];
  substitutions: AdminExistingSub[];
}

/** Søkbart ingrediens-alternativ (vanlig navn + lagrings-id som sendes til serveren). */
export interface CorpusItem {
  id: string;
  name: string;
}

interface Draft {
  alternatives: CorpusItem[];
  rationale: string;
  query: string;
}

const EMPTY_DRAFT: Draft = { alternatives: [], rationale: "", query: "" };

const lineKey = (recipeId: string, position: number): string => `${recipeId}:${position}`;

export function SubstitutionsAdmin({
  recipes,
  corpus,
}: {
  recipes: AdminRecipe[];
  corpus: CorpusItem[];
}) {
  const router = useRouter();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function openEditor(key: string) {
    setOpenKey(key);
    setDraft(EMPTY_DRAFT);
    setError(null);
  }

  function closeEditor() {
    setOpenKey(null);
    setDraft(EMPTY_DRAFT);
    setError(null);
  }

  function addAlternative(item: CorpusItem) {
    setDraft((current) =>
      current.alternatives.some((alt) => alt.id === item.id)
        ? { ...current, query: "" }
        : { ...current, alternatives: [...current.alternatives, item], query: "" },
    );
  }

  function removeAlternative(id: string) {
    setDraft((current) => ({
      ...current,
      alternatives: current.alternatives.filter((alt) => alt.id !== id),
    }));
  }

  function save(recipeId: string, position: number) {
    setError(null);
    const alternativeIds = draft.alternatives.map((alt) => alt.id);
    startTransition(async () => {
      const result = await saveSubstitution({
        recipeId,
        position,
        alternativeIds,
        rationale: draft.rationale,
      });
      if (result.ok) {
        closeEditor();
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  function remove(recipeId: string, substitutionId: string) {
    setError(null);
    startTransition(async () => {
      const result = await deleteSubstitution({ recipeId, substitutionId });
      if (result.ok) {
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div className="mt-8 space-y-8">
      {recipes.map((recipe) => (
        <section key={recipe.id} className="rounded-md border border-gray-200 p-4">
          <h2 className="text-lg font-semibold text-gray-900">{recipe.title}</h2>
          <ul className="mt-3 divide-y divide-gray-100">
            {recipe.lines.map((line) => {
              const key = lineKey(recipe.id, line.position);
              const lineSubs = recipe.substitutions.filter((sub) => sub.position === line.position);
              const isOpen = openKey === key;
              return (
                <li key={line.position} className="py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium text-gray-900">{line.name}</span>
                    {!isOpen ? (
                      <button
                        type="button"
                        onClick={() => openEditor(key)}
                        className="shrink-0 text-sm text-gray-700 hover:text-gray-900 hover:underline"
                      >
                        + Legg til substitutt
                      </button>
                    ) : null}
                  </div>

                  {/* Eksisterende substitusjoner for denne linjen. */}
                  {lineSubs.length > 0 ? (
                    <ul className="mt-2 space-y-1">
                      {lineSubs.map((sub) => (
                        <li
                          key={sub.id}
                          className="flex items-baseline justify-between gap-3 text-sm text-gray-600"
                        >
                          <span>
                            ↔ {sub.alternatives.join(", ")}
                            {sub.rationale ? (
                              <span className="text-gray-400"> · {sub.rationale}</span>
                            ) : null}
                          </span>
                          <button
                            type="button"
                            onClick={() => remove(recipe.id, sub.id)}
                            disabled={isPending}
                            className="shrink-0 text-xs text-red-600 hover:underline disabled:opacity-50"
                            aria-label="Fjern substitusjon"
                          >
                            Fjern
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {/* Editor: søk + legg til ett alternativ om gangen. */}
                  {isOpen ? (
                    <LineEditor
                      corpus={corpus}
                      draft={draft}
                      isPending={isPending}
                      onQuery={(query) => setDraft((current) => ({ ...current, query }))}
                      onPick={addAlternative}
                      onRemove={removeAlternative}
                      onRationale={(rationale) =>
                        setDraft((current) => ({ ...current, rationale }))
                      }
                      onSave={() => save(recipe.id, line.position)}
                      onCancel={closeEditor}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {error ? (
        <p className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function LineEditor({
  corpus,
  draft,
  isPending,
  onQuery,
  onPick,
  onRemove,
  onRationale,
  onSave,
  onCancel,
}: {
  corpus: CorpusItem[];
  draft: Draft;
  isPending: boolean;
  onQuery: (query: string) => void;
  onPick: (item: CorpusItem) => void;
  onRemove: (id: string) => void;
  onRationale: (rationale: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const matches = useMemo(() => {
    const query = foldDiacritics(draft.query.trim().toLowerCase());
    if (query.length === 0) return [];
    const chosen = new Set(draft.alternatives.map((alt) => alt.id));
    return corpus
      .filter(
        (item) => !chosen.has(item.id) && foldDiacritics(item.name.toLowerCase()).includes(query),
      )
      .slice(0, 8);
  }, [corpus, draft.query, draft.alternatives]);

  return (
    <div className="mt-2 rounded-md border border-gray-200 bg-gray-50 p-3">
      {/* Valgte alternativer (chips). */}
      {draft.alternatives.length > 0 ? (
        <ul className="mb-2 flex flex-wrap gap-2">
          {draft.alternatives.map((alt) => (
            <li
              key={alt.id}
              className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-1 text-sm text-gray-800 ring-1 ring-gray-300"
            >
              {alt.name}
              <button
                type="button"
                onClick={() => onRemove(alt.id)}
                className="text-gray-400 hover:text-red-600"
                aria-label={`Fjern ${alt.name}`}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {/* Søk etter substitutt på vanlig navn. */}
      <input
        type="text"
        value={draft.query}
        onChange={(event) => onQuery(event.target.value)}
        placeholder="Søk etter en ingrediens å bytte til …"
        className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
        autoFocus
      />
      {matches.length > 0 ? (
        <ul className="mt-1 max-h-56 overflow-auto rounded-md border border-gray-200 bg-white">
          {matches.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onPick(item)}
                className="block w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-100"
              >
                {item.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <input
        type="text"
        value={draft.rationale}
        onChange={(event) => onRationale(event.target.value)}
        placeholder="Begrunnelse (valgfri), f.eks. for en melkefri variant"
        className="mt-2 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
      />

      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={onSave}
          disabled={isPending || draft.alternatives.length === 0}
          className="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50"
        >
          {isPending ? "Lagrer …" : "Lagre"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={isPending}
          className="text-sm text-gray-600 hover:underline disabled:opacity-50"
        >
          Avbryt
        </button>
      </div>
    </div>
  );
}
