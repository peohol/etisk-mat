"use client";

import { useMemo, useState } from "react";
import type { IsoDate } from "@etisk-mat/domain";
import PageError from "@/app/error";
import { MyShoppingList } from "@/app/konto/MyShoppingList";
import { CookedReceipt } from "@/app/oppskrifter/[slug]/cook/CookedReceipt";
import { BreathingLogo } from "@/components/BreathingLogo";
import type { MyShoppingListData } from "@/lib/shopping-list/shopping-list";
import { Stage } from "./Stage";

/** Handlelista med tenkte varer. Man kan krysse av og på, men ingenting lagres. */
export function ShoppingExample({ data }: { data: MyShoppingListData }) {
  const all = useMemo(() => data.list.groups.flatMap(({ items }) => items), [data]);
  const [checked, setChecked] = useState<ReadonlySet<string>>(
    () => new Set(all.map(({ ingredientId }) => ingredientId)),
  );
  const shown: MyShoppingListData = {
    ...data,
    list: {
      ...data.list,
      groups: data.list.groups.map((group) => ({
        ...group,
        items: group.items.map((item) => ({ ...item, checked: checked.has(item.ingredientId) })),
      })),
    },
  };
  return (
    <Stage id="alt-handlet" active={checked.size === all.length}>
      <div
        data-proves
        onClickCapture={(event) => {
          const box = (event.target as Element).closest("label")?.querySelector("input");
          if (!box) return;
          // Avkryssingen skjer her, så den ekte lista ikke prøver å lagre den på kontoen.
          event.preventDefault();
          event.stopPropagation();
          const boxes = [...event.currentTarget.querySelectorAll("input[type=checkbox]")];
          const item = all[boxes.indexOf(box)];
          if (!item) return;
          setChecked((current) => {
            const next = new Set(current);
            if (!next.delete(item.ingredientId)) next.add(item.ingredientId);
            return next;
          });
        }}
      >
        <MyShoppingList data={shown} />
      </div>
    </Stage>
  );
}

const nothing = () => undefined;
/** Avslutningen i matlagingsmodus for en rett som var planlagt i kalenderen. */
export function CookedExample({ today }: { today: IsoDate }) {
  return (
    <Stage id="ferdig">
      <div className="em-app emd-cook-screen">
        <div className="emd-cook">
          <div className="emd-cook__end">
            <span className="emd-cook__endmark">
              <BreathingLogo size={36} tone="clay" calm respectReducedMotion />
            </span>
            <CookedReceipt
              planned={{
                dishId: "eksempel",
                recipeId: "eksempel",
                cookedOn: today,
                recipeTitle: "Kikertgryte",
                recipeServings: 4,
                tracksCooking: false,
              }}
              measuredMinutes={null}
              outcome="registered"
              pending={false}
              error={null}
              moved={null}
              portions={null}
              setPortions={nothing}
              feedback={null}
              setFeedback={nothing}
              register={nothing}
              undo={nothing}
            />
          </div>
        </div>
      </div>
    </Stage>
  );
}

const EXAMPLE_ERROR = new Error("Eksempel fra illustrasjonsverkstedet");
export function FailedExample() {
  return (
    <Stage id="feil">
      <PageError error={EXAMPLE_ERROR} />
    </Stage>
  );
}
