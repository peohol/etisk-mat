import { useState } from "react";
import {
  chosenAdditions,
  MEAL_COMPONENTS,
  type ChosenSides,
  type MealSideId,
  type SideChoice,
} from "@etisk-mat/domain";
import type { CalendarDish } from "@/lib/meal-calendar/server";
import { upperFirst } from "@/lib/text";
import { Choices } from "./Choices";

const sidesOf = (choices: readonly SideChoice[], sides: CalendarDish["sides"]): MealSideId[] =>
  chosenAdditions(choices, sides).map(({ side }) => side);

/** Tilbehøret til en planlagt rett: ett valg for hver del av måltidet, eller uten. */
export function ChooseSides({
  dish: { sideChoices, sides },
  pending,
  onSave,
}: {
  dish: Pick<CalendarDish, "sideChoices" | "sides">;
  pending: boolean;
  /** Null når valget er det samme som standarden. */
  onSave: (sides: ChosenSides) => void;
}) {
  const [chosen, setChosen] = useState(() => sidesOf(sideChoices, sides));
  const standard = sidesOf(sideChoices, null);
  const isStandard =
    chosen.length === standard.length && standard.every((side) => chosen.includes(side));

  return (
    <div className="emd-wishes" aria-busy={pending}>
      {sideChoices.map(({ component, needed, options }) => {
        const offered = options.map(({ side }) => side);
        const isWithout = !chosen.some((side) => offered.includes(side));
        return (
          <Choices<MealSideId | null>
            key={component}
            legend={upperFirst(MEAL_COMPONENTS[component])}
            hint={needed && isWithout ? "Da er ikke retten en hel middag." : undefined}
            options={[
              ...options.map(({ side, label }) => ({
                id: side,
                label: upperFirst(label),
                on: chosen.includes(side),
              })),
              { id: null, label: "Uten", on: isWithout },
            ]}
            onPick={(side) =>
              setChosen([
                ...chosen.filter((other) => !offered.includes(other)),
                ...(side ? [side] : []),
              ])
            }
          />
        );
      })}
      <button
        type="button"
        className="em-btn em-btn--primary"
        disabled={pending}
        onClick={() => onSave(isStandard ? null : chosen)}
      >
        Lagre
      </button>
    </div>
  );
}
