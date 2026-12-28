"use client";

import { useState } from "react";
import type { IsoDate } from "@etisk-mat/domain";
import { Icon, Sheet } from "@etisk-mat/ui";
import { planDish } from "@/app/kalender/actions";
import { DishPicker } from "@/components/calendar/DishPicker";
import { useCalendarAction } from "@/components/calendar/useCalendarAction";
import { formatDay } from "@/lib/meal-calendar/dates";

/** «Legg til middag» på en dag i kalenderen: søk eller velg, og retten er lagt til. */
export function AddDish({ date, label }: { date: IsoDate; label: string }) {
  const [open, setOpen] = useState(false);
  const { pending, error, run } = useCalendarAction();
  const close = () => setOpen(false);

  return (
    <>
      <button type="button" className="em-linkbtn emd-day__add" onClick={() => setOpen(true)}>
        <Icon name="plus" size={14} /> {label}
      </button>
      {open ? (
        <Sheet title="Velg en rett" subtitle={formatDay(date)} onClose={close}>
          {error ? (
            <p className="em-formerror" role="alert" style={{ marginBottom: 10 }}>
              {error}
            </p>
          ) : null}
          <DishPicker
            pending={pending}
            onPick={({ slug }) => run(() => planDish(slug, date), { onSuccess: close })}
          />
        </Sheet>
      ) : null}
    </>
  );
}
