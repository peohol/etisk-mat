"use client";

import { useState } from "react";
import type { IsoDate } from "@etisk-mat/domain";
import { Icon, Sheet } from "@etisk-mat/ui";
import { planDish } from "@/app/kalender/actions";
import { useCalendarAction } from "@/components/calendar/useCalendarAction";
import { EntityThumbnail } from "@/components/EntityThumbnail";
import { formatDay } from "@/lib/meal-calendar/dates";

/** En oppskrift brukeren kan legge på en dag. */
export interface DishChoice {
  slug: string;
  title: string;
  searchText: string;
  imageUrl?: string;
  totalTimeMinutes?: number;
  /** Laget for å være middag. De andre vises under. */
  isDinner: boolean;
}

/** «Legg til middag» på en dag i kalenderen: søk eller velg, og retten er lagt til. */
export function AddDish({
  date,
  label,
  choices,
  hiddenCount,
}: {
  date: IsoDate;
  label: string;
  choices: readonly DishChoice[];
  /** Rettene som er utelatt fordi de har noe brukeren unngår. */
  hiddenCount: number;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { pending, error, run } = useCalendarAction();

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = choices.filter(({ searchText }) => words.every((word) => searchText.includes(word)));
  const groups = [
    { label: "Middager", dishes: hits.filter((dish) => dish.isDinner) },
    { label: "Andre retter", dishes: hits.filter((dish) => !dish.isDinner) },
  ].filter(({ dishes }) => dishes.length > 0);

  const close = () => {
    setOpen(false);
    setQuery("");
  };

  return (
    <>
      <button type="button" className="em-linkbtn emd-day__add" onClick={() => setOpen(true)}>
        <Icon name="plus" size={14} /> {label}
      </button>
      {open ? (
        <Sheet title="Velg en rett" subtitle={formatDay(date)} onClose={close}>
          <div className="em-search" style={{ marginBottom: 12 }}>
            <Icon name="search" size={16} />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Søk etter rett eller ingrediens"
              aria-label="Søk etter rett eller ingrediens"
            />
          </div>
          {error ? (
            <p className="em-formerror" role="alert" style={{ marginBottom: 10 }}>
              {error}
            </p>
          ) : null}
          <div aria-busy={pending}>
            {groups.map(({ label, dishes }) => (
              <section key={label} style={{ marginBottom: 16 }}>
                <h4 className="em-cardtitle" style={{ marginBottom: 8 }}>
                  {label}
                </h4>
                <ul className="emd-choices">
                  {dishes.map((dish) => (
                    <li key={dish.slug}>
                      <button
                        type="button"
                        className="emd-choice"
                        disabled={pending}
                        onClick={() => run(() => planDish(dish.slug, date), { onSuccess: close })}
                      >
                        <EntityThumbnail imageUrl={dish.imageUrl} icon="book" size={40} />
                        <span className="emd-choice__name">{dish.title}</span>
                        {dish.totalTimeMinutes ? (
                          <span className="em-faint">{dish.totalTimeMinutes} min</span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          {hits.length === 0 ? (
            <p className="em-muted" role="status" style={{ fontSize: 14 }}>
              Ingen retter passer til søket.
            </p>
          ) : null}
          {hiddenCount > 0 ? (
            <p className="em-faint" style={{ fontSize: 13 }}>
              {hiddenCount} {hiddenCount === 1 ? "rett er skjult" : "retter er skjult"} fordi{" "}
              {hiddenCount === 1 ? "den" : "de"} har eller kan ha noe du unngår.
            </p>
          ) : null}
        </Sheet>
      ) : null}
    </>
  );
}
