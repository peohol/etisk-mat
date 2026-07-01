"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { foldDiacritics } from "@etisk-mat/domain";
import { saveWelfareSource, deleteWelfareSource } from "./actions";

/** Et kildedyr-alternativ (verdi som lagres + menneskelig etikett). */
export interface AnimalOption {
  value: string;
  label: string;
}

/** En lagret kildedyr-klassifisering, med navn/etikett slått opp (jargonfritt – ingen rå id-er i UI). */
export interface AdminWelfareSource {
  ingredientId: string;
  ingredientName: string;
  sourceAnimal: string;
  animalLabel: string;
  rationale: string;
}

/** Søkbart ingrediens-alternativ (vanlig navn + lagrings-id som sendes til serveren). */
export interface CorpusItem {
  id: string;
  name: string;
}

interface Draft {
  ingredient: CorpusItem | null;
  sourceAnimal: string;
  rationale: string;
}

const EMPTY_DRAFT: Draft = {
  ingredient: null,
  sourceAnimal: "",
  rationale: "",
};

export function WelfareSourceAdmin({
  classifications,
  ingredientCorpus,
  animalOptions,
}: {
  classifications: AdminWelfareSource[];
  ingredientCorpus: CorpusItem[];
  animalOptions: AnimalOption[];
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function reset() {
    setDraft(EMPTY_DRAFT);
    setEditingId(null);
    setError(null);
  }

  function editExisting(entry: AdminWelfareSource) {
    setEditingId(entry.ingredientId);
    setError(null);
    setDraft({
      ingredient: { id: entry.ingredientId, name: entry.ingredientName },
      sourceAnimal: entry.sourceAnimal,
      rationale: entry.rationale,
    });
  }

  function save() {
    setError(null);
    if (!draft.ingredient) {
      setError("Velg ingrediensen som skal klassifiseres.");
      return;
    }
    if (draft.sourceAnimal.length === 0) {
      setError("Velg kildedyret ingrediensen stammer fra.");
      return;
    }
    const ingredient = draft.ingredient;
    startTransition(async () => {
      const result = await saveWelfareSource({
        ingredientId: ingredient.id,
        sourceAnimal: draft.sourceAnimal,
        rationale: draft.rationale,
      });
      if (result.ok) {
        reset();
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  function remove(ingredientId: string) {
    setError(null);
    startTransition(async () => {
      const result = await deleteWelfareSource({ ingredientId });
      if (result.ok) {
        if (editingId === ingredientId) reset();
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div className="mt-8 space-y-8">
      {/* Eksisterende klassifiseringer. */}
      <section>
        <h2 className="text-lg font-semibold text-gray-900">Kildedyr</h2>
        {classifications.length === 0 ? (
          <p className="mt-2 text-sm text-gray-600">Ingen kildedyr er lagt inn ennå.</p>
        ) : (
          <ul className="mt-3 divide-y divide-gray-100">
            {classifications.map((entry) => (
              <li
                key={entry.ingredientId}
                className="flex items-start justify-between gap-3 py-3"
              >
                <div className="text-sm">
                  <p className="font-medium text-gray-900">
                    {entry.ingredientName}{" "}
                    <span className="font-normal text-gray-600">
                      kommer fra {entry.animalLabel}
                    </span>
                  </p>
                  <p className="mt-0.5 text-gray-500">{entry.rationale}</p>
                </div>
                <div className="flex shrink-0 gap-3">
                  <button
                    type="button"
                    onClick={() => editExisting(entry)}
                    disabled={isPending}
                    className="text-xs text-gray-600 hover:underline disabled:opacity-50"
                  >
                    Endre
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(entry.ingredientId)}
                    disabled={isPending}
                    className="text-xs text-red-600 hover:underline disabled:opacity-50"
                    aria-label={`Fjern kildedyr for ${entry.ingredientName}`}
                  >
                    Fjern
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Legg til / endre. */}
      <section className="rounded-md border border-gray-200 bg-gray-50 p-4">
        <h2 className="text-lg font-semibold text-gray-900">
          {editingId ? "Endre kildedyr" : "Nytt kildedyr"}
        </h2>

        <div className="mt-4 space-y-4">
          <Field label="Animalsk ingrediens">
            <IngredientPicker
              corpus={ingredientCorpus}
              selected={draft.ingredient}
              placeholder="Søk, f.eks. «kjernemelk» …"
              // Ved redigering er ingrediensen låst (klassifiseringen nøkles på den).
              locked={editingId !== null}
              onSelect={(item) => setDraft((current) => ({ ...current, ingredient: item }))}
            />
          </Field>

          <Field label="Kildedyr">
            <select
              value={draft.sourceAnimal}
              onChange={(event) =>
                setDraft((current) => ({ ...current, sourceAnimal: event.target.value }))
              }
              className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
            >
              <option value="">Velg kildedyr …</option>
              {animalOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Begrunnelse">
            <textarea
              value={draft.rationale}
              onChange={(event) =>
                setDraft((current) => ({ ...current, rationale: event.target.value }))
              }
              rows={2}
              placeholder="Hvorfor stammer ingrediensen fra dette dyret? F.eks. «Kjernemelk er et kumelkprodukt.»"
              className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
            />
          </Field>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={save}
              disabled={isPending}
              className="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50"
            >
              {isPending ? "Lagrer …" : editingId ? "Lagre endring" : "Legg til kildedyr"}
            </button>
            {editingId ? (
              <button
                type="button"
                onClick={reset}
                disabled={isPending}
                className="text-sm text-gray-600 hover:underline disabled:opacity-50"
              >
                Avbryt
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {error ? (
        <p className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-gray-700">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

/** Søk-og-velg på vanlig ingrediensnavn. Viser valgt ingrediens som en chip med «bytt»-mulighet. */
function IngredientPicker({
  corpus,
  selected,
  placeholder,
  locked = false,
  onSelect,
}: {
  corpus: CorpusItem[];
  selected: CorpusItem | null;
  placeholder: string;
  locked?: boolean;
  onSelect: (item: CorpusItem | null) => void;
}) {
  const [query, setQuery] = useState("");

  const matches = useMemo(() => {
    const folded = foldDiacritics(query.trim().toLowerCase());
    if (folded.length === 0) return [];
    return corpus
      .filter((item) => foldDiacritics(item.name.toLowerCase()).includes(folded))
      .slice(0, 8);
  }, [corpus, query]);

  if (selected) {
    return (
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-sm text-gray-800 ring-1 ring-gray-300">
          {selected.name}
        </span>
        {!locked ? (
          <button
            type="button"
            onClick={() => {
              onSelect(null);
              setQuery("");
            }}
            className="text-xs text-gray-500 hover:text-gray-800 hover:underline"
          >
            Bytt
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div>
      <input
        type="text"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={placeholder}
        className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
      />
      {matches.length > 0 ? (
        <ul className="mt-1 max-h-56 overflow-auto rounded-md border border-gray-200 bg-white">
          {matches.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  onSelect(item);
                  setQuery("");
                }}
                className="block w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-100"
              >
                {item.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
