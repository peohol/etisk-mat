"use client";

import { useMemo, useState, useTransition } from "react";
import { addOwnItem, removeOwnItems, setOwnItemBought } from "@/app/handleliste/actions";
import type { OwnItem } from "@/lib/shopping-list/calendar-store";
import { CheckRow } from "./ShoppingRows";
import { useChecks } from "./useChecks";

const OFFLINE = { error: "Fikk ikke kontakt. Sjekk nettet og prøv igjen." };

/** Varer brukeren skriver selv, uten kobling til noen rett. */
export function OwnItems({ items }: { items: readonly OwnItem[] }) {
  const [draft, setDraft] = useState({ id: "", text: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const rows = useMemo(
    () => items.map(({ id, text, bought }) => ({ id, text, checked: bought })),
    [items],
  );
  const checks = useChecks(rows, ({ id }, checked) => setOwnItemBought(id, checked));
  const checked = rows.filter(checks.isChecked);

  const run = (action: () => Promise<{ error?: string }>, onSuccess?: () => void) => {
    setError(null);
    startTransition(async () => {
      const result = await action().catch(() => OFFLINE);
      if (result.error) setError(result.error);
      else onSuccess?.();
    });
  };

  return (
    <section className="emd-shop__part" aria-labelledby="andre-varer">
      <h2 id="andre-varer" className="em-cardtitle">
        Andre varer
      </h2>
      {rows.length > 0 ? (
        <ul className="emd-shoplist">
          {rows.map((row) => (
            <CheckRow
              key={row.id}
              checked={checks.isChecked(row)}
              onToggle={() => checks.toggle(row)}
            >
              {row.text}
            </CheckRow>
          ))}
        </ul>
      ) : null}
      <form
        className="emd-shop__add"
        onSubmit={(event) => {
          event.preventDefault();
          if (pending || draft.text.trim() === "") return;
          run(
            () => addOwnItem(draft.id, draft.text),
            () => setDraft({ id: "", text: "" }),
          );
        }}
      >
        <input
          className="em-input"
          value={draft.text}
          maxLength={120}
          placeholder="Skriv en vare"
          aria-label="Skriv en vare"
          enterKeyHint="done"
          // Id-en hører til teksten, så et nytt forsøk med den samme ikke gir varen to ganger.
          onChange={({ target }) => setDraft({ id: crypto.randomUUID(), text: target.value })}
        />
        <button type="submit" className="em-btn em-btn--ghost" disabled={pending}>
          Legg til
        </button>
      </form>
      {checked.length > 0 ? (
        <button
          type="button"
          className="em-linkbtn emd-shop__clear"
          disabled={pending}
          onClick={() => run(() => removeOwnItems(checked.map(({ id }) => id)))}
        >
          Fjern avkryssede
        </button>
      ) : null}
      {(error ?? checks.error) ? (
        <p className="em-formerror" role="alert">
          {error ?? checks.error}
        </p>
      ) : null}
    </section>
  );
}
