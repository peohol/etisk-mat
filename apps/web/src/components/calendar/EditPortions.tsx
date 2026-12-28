"use client";

import { useState } from "react";
import { cookingDay, seenPortions, type IsoDate, type Portions } from "@etisk-mat/domain";
import { setPortions } from "@/app/kalender/actions";
import type { KnownDish } from "@/lib/meal-calendar/server";
import { useAnnounce } from "./CalendarNotices";
import { PortionsSheet } from "./PortionsSheet";

/** Porsjonsarket for en rett i kalenderen, med angring i beskjeden nederst. */
export function EditPortions({
  dish,
  today,
  usualEating,
  onClose,
}: {
  dish: KnownDish;
  today: IsoDate;
  usualEating?: number | null;
  onClose: () => void;
}) {
  const announce = useAnnounce();
  // Det brukeren så da arket ble åpnet, også om siden oppdateres imens.
  const [seen] = useState(() => seenPortions(dish));
  const saved = (portions: Portions) => {
    onClose();
    const { servings, eating, leftovers } = seen;
    announce({
      text: `Porsjonene til ${dish.recipe.title} er lagret.`,
      undo: () => setPortions({ ...seen, ...portions }, { servings, eating, leftovers }),
    });
  };
  return (
    <PortionsSheet
      title={dish.recipe.title}
      seen={seen}
      cookingDay={cookingDay(dish)}
      used={dish.cooked?.used}
      recipeServings={dish.recipe.servings}
      usualEating={usualEating}
      today={today}
      onSaved={saved}
      onClose={onClose}
    />
  );
}
