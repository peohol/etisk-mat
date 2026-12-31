"use client";

import { Fragment, useState } from "react";
import { Sheet } from "@etisk-mat/ui";
import { previewShopping } from "@/app/handleliste/actions";
import {
  hasChanges,
  type CalendarChange,
  type ListChanges,
  type TripChanges,
} from "@/lib/shopping-list/changes";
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
      title={trips ? "Handlelista endres" : "Vil du endre kalenderen?"}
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
        trips.map(({ from, title, toBuy, atHome }) => (
          <section key={from} className="emd-shopdiff">
            <h4 className="em-cardtitle">{title}</h4>
            <Changes changes={toBuy} />
            {hasChanges(atHome) ? (
              <>
                <h5 className="em-cardtitle">Sjekk at du har nok hjemme</h5>
                <Changes changes={atHome} />
              </>
            ) : null}
          </section>
        ))
      ) : (
        <p>Vi får ikke vist hva dette gjør med handlelista akkurat nå. Du kan endre likevel.</p>
      )}
    </Sheet>
  );
}

function Changes({ changes: { added, removed, changed } }: { changes: ListChanges }) {
  const parts: [label: string, items: string[]][] = [
    ["Nytt", added],
    ["Utgår", removed],
    ["Endret", changed],
  ];
  return (
    <dl>
      {parts.map(([label, items]) =>
        items.length > 0 ? (
          <Fragment key={label}>
            <dt>{label}</dt>
            <dd>{items.join(", ")}</dd>
          </Fragment>
        ) : null,
      )}
    </dl>
  );
}
