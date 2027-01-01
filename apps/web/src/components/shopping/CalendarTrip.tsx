"use client";

import { useMemo } from "react";
import Link from "next/link";
import type { IsoDate, ShoppingNeed } from "@etisk-mat/domain";
import { EmptyState } from "@etisk-mat/ui";
import { setBought } from "@/app/handleliste/actions";
import { formatDay, relativeDay } from "@/lib/meal-calendar/dates";
import { approximateAmountText } from "@/lib/format-quantity";
import { Notes } from "@/components/Notes";
import { wordList } from "@/lib/text";
import { itemsOf, type CalendarTrip } from "@/lib/shopping-list/trips";
import { ShoppingGroups, ShoppingNotes, ShoppingSummary } from "./ShoppingRows";
import { checkable, useChecks } from "./useChecks";

/** Varene til rettene som handles inn samlet. */
export function CalendarTripList({
  trip,
  title,
  today,
}: {
  trip: CalendarTrip;
  title: string;
  today: IsoDate;
}) {
  const { list, atHome, needs, alreadyBought, dishes, surplus } = trip;
  const toBuy = useMemo(() => list.groups.flatMap((group) => group.items.map(checkable)), [list]);
  const toCheck = useMemo(
    () => atHome.groups.flatMap((group) => group.items.map(checkable)),
    [atHome],
  );
  const save = ({ id }: { id: string }, checked: boolean) =>
    setBought(needs[id] as ShoppingNeed[], checked, alreadyBought[id]);
  const bought = useChecks(toBuy, save);
  const found = useChecks(toCheck, save);
  const error = bought.error ?? found.error;
  const missing = dishes.filter(({ recipe }) => !recipe).length;

  return (
    <section className="emd-shop__part" aria-label={title}>
      <h2 className="em-cardtitle">{title}</h2>
      <ul className="emd-shop__dishes">
        {dishes.map(({ id, date, recipe, sides }) =>
          recipe ? (
            <li key={id}>
              <Link href={`/oppskrifter/${recipe.slug}`} className="em-link">
                {recipe.title}
              </Link>{" "}
              {sides.length > 0 ? `med ${wordList(sides)} ` : null}
              <span className="em-faint">{relativeDay(date, today)}</span>
            </li>
          ) : null,
        )}
      </ul>
      {missing > 0 ? (
        <p className="em-muted">
          {missing === 1 ? "Én rett er" : `${missing} retter er`} ikke med, fordi oppskriften ikke
          er tilgjengelig lenger.
        </p>
      ) : null}
      {error ? (
        <p className="em-formerror emd-shop__error" role="alert">
          {error}
        </p>
      ) : null}
      {list.itemCount > 0 ? (
        <>
          <ShoppingSummary list={list} checkedCount={bought.checkedCount} />
          <ShoppingGroups
            list={list}
            isChecked={(item) => bought.isChecked(checkable(item))}
            onToggle={(item) => bought.toggle(checkable(item))}
          />
        </>
      ) : null}
      {atHome.itemCount > 0 ? (
        <>
          <div>
            <h3 className="em-listtitle">Sjekk at du har nok hjemme</h3>
            <p className="em-muted">
              {itemsOf(atHome).some(({ openPack }) => openPack?.restFrom)
                ? "Varer du har sagt at du har, og rester fra tidligere retter."
                : "Du har sagt at du har disse varene."}{" "}
              Prisen er ikke med i summen.
            </p>
          </div>
          <ShoppingGroups
            list={atHome}
            isChecked={(item) => found.isChecked(checkable(item))}
            onToggle={(item) => found.toggle(checkable(item))}
          />
        </>
      ) : null}
      {/* Under lista, så ingenting flytter seg mens man krysser av. */}
      {list.itemCount > 0 && bought.checkedCount === list.itemCount ? (
        <EmptyState
          illustration={{ name: "alt-er-handlet", height: 96 }}
          beside
          title="Alt er handlet"
          text="Varene forsvinner herfra når rettene er laget."
        />
      ) : null}
      {list.itemCount > 0 ? (
        <ShoppingNotes
          list={list}
          amounts="Mengdene er summert på tvers av rettene, for porsjonene du har valgt i kalenderen, og rundet opp til hele pakninger og stykker når vi vet hvordan varen selges."
        />
      ) : null}
      {surplus.length > 0 ? (
        <Notes label={`Blir til overs (${surplus.length})`}>
          <ul>
            {surplus.map(({ ingredientId, name, amount, until }) => (
              <li key={`${ingredientId}:${until}`}>
                {name}: {approximateAmountText(amount.quantity, amount.unit)}
                {amount.isDrained ? " uten væske" : ""}, kan brukes til {formatDay(until)}
              </li>
            ))}
          </ul>
          <p className="em-faint">Anslag for å planlegge. Det som står på pakken, går foran.</p>
        </Notes>
      ) : null}
    </section>
  );
}
