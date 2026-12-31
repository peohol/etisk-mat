"use client";

import { useId, useOptimistic, useState, useTransition } from "react";
import { saveShoppingWeekdays } from "@/app/handleliste/actions";

const WEEKDAYS = ["mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag", "søndag"] as const;
const LIST = new Intl.ListFormat("nb-NO", { type: "conjunction" });

/** De faste handledagene. Lista deles på dem, så maten til en dag står på siste handledag før den. */
export function ShoppingDays({ weekdays }: { weekdays: readonly number[] }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useOptimistic(weekdays);
  const [pending, startTransition] = useTransition();

  const toggle = (day: number) => {
    const next = chosen.includes(day)
      ? chosen.filter((other) => other !== day)
      : [...chosen, day].sort((a, b) => a - b);
    setError(null);
    startTransition(async () => {
      setChosen(next);
      const result = await saveShoppingWeekdays([...next]).catch(() => ({
        error: "Fikk ikke kontakt. Sjekk nettet og prøv igjen.",
      }));
      if (result.error) setError(result.error);
    });
  };

  return (
    <section className="emd-shopdays">
      <p>
        {chosen.length > 0
          ? `Du handler på ${LIST.format(chosen.map((day) => `${WEEKDAYS[day - 1]!}er`))}.`
          : "Handler du på faste dager?"}{" "}
        <button
          type="button"
          className="em-linkbtn"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => setOpen(!open)}
        >
          {open ? "Ferdig" : chosen.length > 0 ? "Endre" : "Velg dager"}
        </button>
      </p>
      {open ? (
        <div id={id}>
          <div className="em-seg em-seg--full" role="group" aria-label="Dagene du handler">
            {WEEKDAYS.map((name, index) => (
              <button
                key={name}
                type="button"
                aria-pressed={chosen.includes(index + 1)}
                aria-label={name}
                disabled={pending}
                onClick={() => toggle(index + 1)}
              >
                {name.slice(0, 2)}
              </button>
            ))}
          </div>
          <p className="em-muted">
            Lista deles på dagene du velger. Maten til en dag handles på siste handledag før den,
            eller samme dag.
          </p>
        </div>
      ) : null}
      {error ? (
        <p className="em-formerror" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
