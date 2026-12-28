"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import type { CalendarResult } from "@/app/kalender/actions";
import { useCalendarAction } from "./useCalendarAction";

/* Beskjeden om siste endring. Den står utenfor radene, fordi en rad kan forsvinne fra dagen når den endres. */

interface Notice {
  text: string;
  undo?: () => Promise<CalendarResult>;
}

const NoticeContext = createContext<((notice: Notice) => void) | null>(null);

export function useAnnounce() {
  const announce = useContext(NoticeContext);
  if (!announce) throw new Error("useAnnounce må brukes inne i CalendarNotices.");
  return announce;
}

export function CalendarNotices({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<{ id: number; notice: Notice } | null>(null);
  const announce = (notice: Notice) =>
    setCurrent((previous) => ({ id: (previous?.id ?? 0) + 1, notice }));

  return (
    <NoticeContext value={announce}>
      {children}
      <div className="emd-notice" role="status">
        {current ? (
          // Ny nøkkel per beskjed, så en feil fra forrige angring ikke blir stående.
          <NoticeText key={current.id} notice={current.notice} onDone={() => setCurrent(null)} />
        ) : null}
      </div>
    </NoticeContext>
  );
}

function NoticeText({ notice: { text, undo }, onDone }: { notice: Notice; onDone: () => void }) {
  const { pending, error, run } = useCalendarAction();
  return (
    <p>
      <span>{error ?? text}</span>
      <button
        type="button"
        className="em-linkbtn"
        disabled={pending}
        onClick={undo ? () => run(undo, { onSuccess: onDone }) : onDone}
      >
        {undo ? "Angre" : "Lukk"}
      </button>
    </p>
  );
}
