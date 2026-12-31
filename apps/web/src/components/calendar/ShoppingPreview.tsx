"use client";

import { useState } from "react";
import { Sheet } from "@etisk-mat/ui";
import { previewShopping } from "@/app/handleliste/actions";
import type { CalendarChange, ItemChange, TripChanges } from "@/lib/shopping-list/changes";
import type { useCalendarAction } from "./useCalendarAction";

interface Waiting {
  trips: TripChanges[] | null;
  label: string;
  save: () => void;
}

/**
 * Viser hva en endring gjør med handlelista før den lagres. Endres ikke lista, lagres det med en gang. `label` er
 * teksten på knappen som lagrer.
 */
export function useShoppingPreview(
  run: ReturnType<typeof useCalendarAction>["run"],
  onError?: (error: string) => void,
) {
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const preview = (change: CalendarChange, label: string, save: () => void) =>
    run(() => previewShopping(change), {
      onSuccess: ({ trips = null }) => {
        if (trips?.length === 0) save();
        else setWaiting({ trips, label, save });
      },
      onError,
    });
  return { preview, waiting, cancel: () => setWaiting(null) };
}

const names = (items: readonly ItemChange[]) =>
  items
    .map(({ name, amount, bought }) =>
      [name, amount, bought ? "(handlet)" : null].filter(Boolean).join(" "),
    )
    .join(", ");

/** Forskjellen på handlelista, med valget om å lagre eller gå tilbake. */
export function ShoppingPreviewSheet({
  waiting: { trips, label, save },
  subtitle,
  pending,
  error,
  onBack,
  onClose,
}: {
  waiting: Waiting;
  subtitle: string;
  pending: boolean;
  error?: string | null;
  onBack: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      key="handleliste"
      title="Handlelista endres"
      subtitle={subtitle}
      onClose={onClose}
      centered
      footer={
        <div className="emd-shopdiff__actions">
          {error ? (
            <p className="em-formerror" role="alert">
              {error}
            </p>
          ) : null}
          <button
            type="button"
            className="em-btn em-btn--primary"
            disabled={pending}
            onClick={save}
          >
            {label}
          </button>
          <button type="button" className="em-btn" disabled={pending} onClick={onBack}>
            Tilbake
          </button>
        </div>
      }
    >
      {trips ? (
        trips.map(({ from, title, added, removed, changed }) => (
          <section key={from} className="emd-shopdiff">
            <h4 className="em-cardtitle">{title}</h4>
            <dl>
              <Part label="Nytt" text={names(added)} />
              <Part label="Utgår" text={names(removed)} />
              <Part
                label="Endret mengde"
                text={changed
                  .map(({ name, before, after }) => `${name} fra ${before} til ${after}`)
                  .join(", ")}
              />
            </dl>
          </section>
        ))
      ) : (
        <p>Vi får ikke vist hva dette gjør med handlelista akkurat nå. Du kan endre likevel.</p>
      )}
    </Sheet>
  );
}

function Part({ label, text }: { label: string; text: string }) {
  return text ? (
    <>
      <dt>{label}</dt>
      <dd>{text}</dd>
    </>
  ) : null;
}
