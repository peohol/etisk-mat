"use client";

import { useState } from "react";
import { Icon } from "@etisk-mat/ui";
import { EntityThumbnail } from "@/components/EntityThumbnail";
import { useCalendarEditor } from "./CalendarEditor";

/** En oppskrift brukeren kan legge på en dag. */
export interface DishChoice {
  id: string;
  slug: string;
  title: string;
  searchText: string;
  imageUrl?: string;
  totalTimeMinutes?: number;
  /** Laget for å være middag. De andre vises under. */
  isDinner: boolean;
  /** «Ikke foreslå igjen». Retten vises bare når brukeren søker. */
  blocked: boolean;
}

/** Søk eller velg en rett. Innholdet i et ark. */
export function DishPicker({
  pending,
  without,
  onPick,
}: {
  pending: boolean;
  /** Retten som skal byttes ut. */
  without?: string;
  onPick: (dish: DishChoice) => void;
}) {
  const { choices, hiddenCount } = useCalendarEditor();
  const [query, setQuery] = useState("");

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = choices.filter(
    ({ id, searchText, blocked }) =>
      id !== without &&
      (words.length > 0 || !blocked) &&
      words.every((word) => searchText.includes(word)),
  );
  const groups = [
    { label: "Middager", dishes: hits.filter((dish) => dish.isDinner) },
    { label: "Andre retter", dishes: hits.filter((dish) => !dish.isDinner) },
  ].filter(({ dishes }) => dishes.length > 0);

  return (
    <>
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
      <div aria-busy={pending}>
        {groups.map(({ label, dishes }) => (
          <section key={label} style={{ marginBottom: 16 }}>
            <h4 className="em-cardtitle" style={{ marginBottom: 8 }}>
              {label}
            </h4>
            <ul className="emd-choices">
              {dishes.map((dish) => (
                <li key={dish.id}>
                  <button
                    type="button"
                    className="emd-choice"
                    disabled={pending}
                    onClick={() => onPick(dish)}
                  >
                    <EntityThumbnail imageUrl={dish.imageUrl} icon="book" size={40} />
                    <span className="emd-choice__name">
                      {dish.title}
                      {dish.blocked ? <small>Du har valgt «Ikke foreslå igjen»</small> : null}
                    </span>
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
    </>
  );
}
