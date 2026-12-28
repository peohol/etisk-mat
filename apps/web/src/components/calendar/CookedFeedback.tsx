"use client";

import { useState } from "react";
import type { DishFeedback, SavedFeedback } from "@etisk-mat/domain";
import { Sheet } from "@etisk-mat/ui";
import { useCalendarEditor } from "./CalendarEditor";
import { FeedbackForm, feedbackText } from "./FeedbackForm";

/* Notatet på en laget rett i kalenderen. Vises bare når brukeren har valgt å føre statistikk. */

export function FeedbackSummary({ feedback }: { feedback: DishFeedback }) {
  const { tracksCooking } = useCalendarEditor();
  return tracksCooking ? <span className="emd-dish__meta">{feedbackText(feedback)}</span> : null;
}

export function EditFeedback({
  title,
  cookedId,
  saved,
}: {
  title: string;
  cookedId: string;
  saved: SavedFeedback | null;
}) {
  const { tracksCooking } = useCalendarEditor();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  if (!tracksCooking) return null;
  return (
    <>
      <button type="button" className="em-linkbtn emd-dish__small" onClick={() => setOpen(true)}>
        {saved ? "Endre notatet" : "Noter tid og smak"}
      </button>
      {open ? (
        <Sheet title="Slik gikk det" subtitle={title} onClose={close} centered>
          <FeedbackForm cookedId={cookedId} saved={saved} onSaved={close} />
        </Sheet>
      ) : null}
    </>
  );
}
