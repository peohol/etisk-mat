"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { foldDiacritics } from "@etisk-mat/domain";
import { saveDataBorrow, deleteDataBorrow } from "./actions";

/** En utlåner-ingrediens (vanlig navn + id), for «lånt fra X»-visning. */
export interface Lender {
  id: string;
  name: string;
}

/** Et lagret datalån, med navn slått opp (jargonfritt – ingen rå id-er i UI). */
export interface AdminBorrow {
  ingredientId: string;
  borrowerName: string;
  nutritionFrom?: Lender;
  densityFrom?: Lender;
  rationale: string;
}

/** Søkbart ingrediens-alternativ (vanlig navn + lagrings-id som sendes til serveren). */
export interface CorpusItem {
  id: string;
  name: string;
}

interface Draft {
  borrower: CorpusItem | null;
  lender: CorpusItem | null;
  borrowNutrition: boolean;
  borrowDensity: boolean;
  rationale: string;
}

const EMPTY_DRAFT: Draft = {
  borrower: null,
  lender: null,
  borrowNutrition: true,
  borrowDensity: true,
  rationale: "",
};

/**
 * «… låner X fra Y»-setning på norsk. Håndterer også det sjeldne tilfellet der næring og vekt er lånt
 * fra ULIKE utlånere (kan ikke lages i dette UI-et, men kan finnes i seedede data) ved å vise begge.
 */
function borrowedPhrase(borrow: AdminBorrow): string {
  const { nutritionFrom, densityFrom } = borrow;
  if (nutritionFrom && densityFrom) {
    return nutritionFrom.id === densityFrom.id
      ? `låner næring og vekt fra ${nutritionFrom.name}`
      : `låner næring fra ${nutritionFrom.name} og vekt fra ${densityFrom.name}`;
  }
  if (nutritionFrom) return `låner næring fra ${nutritionFrom.name}`;
  if (densityFrom) return `låner vekt fra ${densityFrom.name}`;
  return "";
}

export function DataBorrowAdmin({
  borrows,
  borrowerCorpus,
  lenderCorpus,
}: {
  borrows: AdminBorrow[];
  borrowerCorpus: CorpusItem[];
  lenderCorpus: CorpusItem[];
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

  function editExisting(borrow: AdminBorrow) {
    // Forhåndsutfyll skjemaet. UI-et bruker ÉN utlåner; et lagret lån med ulike utlånere for næring og
    // vekt (sjelden) kollapses til den første utlåneren ved redigering.
    const lender = borrow.nutritionFrom ?? borrow.densityFrom ?? null;
    setEditingId(borrow.ingredientId);
    setError(null);
    setDraft({
      borrower: { id: borrow.ingredientId, name: borrow.borrowerName },
      lender,
      borrowNutrition: borrow.nutritionFrom !== undefined,
      borrowDensity: borrow.densityFrom !== undefined,
      rationale: borrow.rationale,
    });
  }

  function save() {
    setError(null);
    if (!draft.borrower) {
      setError("Velg ingrediensen som mangler data.");
      return;
    }
    if (!draft.lender) {
      setError("Velg ingrediensen det skal lånes fra.");
      return;
    }
    const borrower = draft.borrower;
    const lender = draft.lender;
    startTransition(async () => {
      const result = await saveDataBorrow({
        ingredientId: borrower.id,
        lenderId: lender.id,
        borrowNutrition: draft.borrowNutrition,
        borrowDensity: draft.borrowDensity,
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
      const result = await deleteDataBorrow({ ingredientId });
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
      {/* Eksisterende datalån. */}
      <section>
        <h2 className="text-lg font-semibold text-gray-900">Datalån</h2>
        {borrows.length === 0 ? (
          <p className="mt-2 text-sm text-gray-600">Ingen datalån er lagt inn ennå.</p>
        ) : (
          <ul className="mt-3 divide-y divide-gray-100">
            {borrows.map((borrow) => (
              <li
                key={borrow.ingredientId}
                className="flex items-start justify-between gap-3 py-3"
              >
                <div className="text-sm">
                  <p className="font-medium text-gray-900">
                    {borrow.borrowerName}{" "}
                    <span className="font-normal text-gray-600">{borrowedPhrase(borrow)}</span>
                  </p>
                  <p className="mt-0.5 text-gray-500">{borrow.rationale}</p>
                </div>
                <div className="flex shrink-0 gap-3">
                  <button
                    type="button"
                    onClick={() => editExisting(borrow)}
                    disabled={isPending}
                    className="text-xs text-gray-600 hover:underline disabled:opacity-50"
                  >
                    Endre
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(borrow.ingredientId)}
                    disabled={isPending}
                    className="text-xs text-red-600 hover:underline disabled:opacity-50"
                    aria-label={`Fjern datalån for ${borrow.borrowerName}`}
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
          {editingId ? "Endre datalån" : "Nytt datalån"}
        </h2>

        <div className="mt-4 space-y-4">
          <Field label="Ingrediensen som mangler data">
            <IngredientPicker
              corpus={borrowerCorpus}
              selected={draft.borrower}
              placeholder="Søk, f.eks. «limesaft» …"
              // Ved redigering er låntakeren låst (lånet nøkles på den).
              locked={editingId !== null}
              onSelect={(item) => setDraft((current) => ({ ...current, borrower: item }))}
            />
          </Field>

          <Field label="Lån fra denne ingrediensen (fra Matvaretabellen)">
            <IngredientPicker
              corpus={lenderCorpus}
              selected={draft.lender}
              placeholder="Søk, f.eks. «sitronsaft» …"
              onSelect={(item) => setDraft((current) => ({ ...current, lender: item }))}
            />
          </Field>

          <fieldset>
            <legend className="text-sm font-medium text-gray-700">Hva skal lånes?</legend>
            <div className="mt-2 flex flex-wrap gap-4">
              <Checkbox
                label="Næring (kalorier, protein, …)"
                checked={draft.borrowNutrition}
                onChange={(checked) =>
                  setDraft((current) => ({ ...current, borrowNutrition: checked }))
                }
              />
              <Checkbox
                label="Vekt (tetthet, for ts/ss/ml → gram)"
                checked={draft.borrowDensity}
                onChange={(checked) =>
                  setDraft((current) => ({ ...current, borrowDensity: checked }))
                }
              />
            </div>
          </fieldset>

          <Field label="Begrunnelse">
            <textarea
              value={draft.rationale}
              onChange={(event) =>
                setDraft((current) => ({ ...current, rationale: event.target.value }))
              }
              rows={2}
              placeholder="Hvorfor er de to ingrediensene like nok? F.eks. «Limesaft og sitronsaft er nær identiske sitrusjuicer.»"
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
              {isPending ? "Lagrer …" : editingId ? "Lagre endring" : "Legg til datalån"}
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

function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="inline-flex items-center gap-2 text-sm text-gray-800">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 rounded border-gray-300"
      />
      {label}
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
