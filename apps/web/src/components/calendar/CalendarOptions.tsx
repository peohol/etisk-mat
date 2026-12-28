"use client";

import { useOptimistic } from "react";
import { blockDish, setCookingTracking } from "@/app/kalender/actions";
import { useAnnounce } from "./CalendarNotices";
import { useCalendarAction } from "./useCalendarAction";

/** Valgene nederst i kalenderen: egen statistikk, og rettene som ikke skal foreslås. */
export function CalendarOptions({
  tracksCooking,
  blocked,
}: {
  tracksCooking: boolean;
  blocked: readonly { id: string; title: string }[];
}) {
  const announce = useAnnounce();
  const { pending, run } = useCalendarAction();
  const [tracking, setTracking] = useOptimistic(tracksCooking);
  const onError = (text: string) => announce({ text });

  return (
    <section className="emd-options" aria-labelledby="valg">
      <h2 id="valg" className="em-cardtitle">
        Valg
      </h2>
      <label className="emd-options__choice">
        <input
          type="checkbox"
          checked={tracking}
          disabled={pending}
          onChange={({ target }) => {
            const on = target.checked;
            run(() => setCookingTracking(on), { before: () => setTracking(on), onError });
          }}
        />
        <span>
          Noter tid, vanskelighet og smak etter matlagingen
          <small>
            Bare du ser notatene. Slår du av valget, blir de liggende til du slår det på.
          </small>
        </span>
      </label>
      {blocked.length > 0 ? (
        <div>
          <h3>Retter som ikke foreslås</h3>
          <ul>
            {blocked.map(({ id, title }) => (
              <li key={id}>
                {title}
                <button
                  type="button"
                  className="em-linkbtn"
                  aria-label={`Foreslå ${title} igjen`}
                  disabled={pending}
                  onClick={() =>
                    run(() => blockDish(id, false), {
                      onSuccess: () =>
                        announce({
                          text: `${title} kan foreslås igjen.`,
                          undo: () => blockDish(id, true),
                        }),
                      onError,
                    })
                  }
                >
                  Foreslå igjen
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
