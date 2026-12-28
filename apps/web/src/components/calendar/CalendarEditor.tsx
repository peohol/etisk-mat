"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { CalendarDish } from "@/lib/meal-calendar/server";
import { CalendarNotices } from "./CalendarNotices";
import type { DishChoice } from "./DishPicker";

/* Det alle dagene i kalenderen deler: rettene man kan velge, det som ligger på dagene fremover, og beskjeden om siste
   endring. */

interface EditorData {
  choices: readonly DishChoice[];
  /** Rettene som er utelatt fordi de har noe brukeren unngår. */
  hiddenCount: number;
  /** Det som ligger på dagene man kan flytte til. */
  ahead: readonly CalendarDish[];
  /** Porsjonene som ble spist samme dag sist brukeren sa det. */
  usualEating: number | null;
  /** Brukeren har valgt å notere tid, vanskelighet og smak. */
  tracksCooking: boolean;
}

const EditorContext = createContext<EditorData | null>(null);

export function useCalendarEditor() {
  const editor = useContext(EditorContext);
  if (!editor) throw new Error("useCalendarEditor må brukes inne i CalendarEditor.");
  return editor;
}

export function CalendarEditor({ children, ...data }: EditorData & { children: ReactNode }) {
  return (
    <EditorContext value={data}>
      <CalendarNotices>{children}</CalendarNotices>
    </EditorContext>
  );
}
