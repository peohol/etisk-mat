"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import type { CalendarResult } from "@/app/kalender/actions";
import type { CalendarDish } from "@/lib/meal-calendar/server";
import type { DishChoice } from "./DishPicker";
import { useCalendarAction } from "./useCalendarAction";

/* Det alle dagene i kalenderen deler: rettene man kan velge, det som ligger på dagene fremover, og beskjeden om siste
   endring. Beskjeden står her fordi raden forsvinner fra dagen når retten flyttes. */

interface EditorData {
  choices: readonly DishChoice[];
  /** Rettene som er utelatt fordi de har noe brukeren unngår. */
  hiddenCount: number;
  /** Det som ligger på dagene man kan flytte til. */
  ahead: readonly CalendarDish[];
}

interface Notice {
  text: string;
  undo: () => Promise<CalendarResult>;
}

const EditorContext = createContext<(EditorData & { announce: (notice: Notice) => void }) | null>(
  null,
);

export function useCalendarEditor() {
  const editor = useContext(EditorContext);
  if (!editor) throw new Error("useCalendarEditor må brukes inne i CalendarEditor.");
  return editor;
}

export function CalendarEditor({ children, ...data }: EditorData & { children: ReactNode }) {
  const [current, setCurrent] = useState<{ id: number; notice: Notice } | null>(null);
  const announce = (notice: Notice) =>
    setCurrent((previous) => ({ id: (previous?.id ?? 0) + 1, notice }));

  return (
    <EditorContext value={{ ...data, announce }}>
      {children}
      <div className="emd-notice" role="status">
        {current ? (
          // Ny nøkkel per beskjed, så en feil fra forrige angring ikke blir stående.
          <NoticeText key={current.id} notice={current.notice} onDone={() => setCurrent(null)} />
        ) : null}
      </div>
    </EditorContext>
  );
}

function NoticeText({ notice, onDone }: { notice: Notice; onDone: () => void }) {
  const { pending, error, run } = useCalendarAction();
  return (
    <p>
      <span>{error ?? notice.text}</span>
      <button
        type="button"
        className="em-linkbtn"
        disabled={pending}
        onClick={() => run(notice.undo, { onSuccess: onDone })}
      >
        Angre
      </button>
    </p>
  );
}
