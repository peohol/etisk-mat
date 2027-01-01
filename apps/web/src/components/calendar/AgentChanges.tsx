"use client";

import { undoAgentCalendarChange } from "@/app/kalender/actions";
import { AnimatedDetails } from "@/components/AnimatedDetails";
import { useAnnounce } from "./CalendarNotices";
import { useCalendarAction } from "./useCalendarAction";

export interface AgentChange {
  id: string;
  /** «ChatGPT endret kalenderen i dag kl. 18.40». */
  heading: string;
  lines: readonly string[];
}

/** Det KI-assistenten har endret det siste døgnet, med angring. Må stå inne i `CalendarNotices`. */
export function AgentChanges({ changes }: { changes: readonly AgentChange[] }) {
  const announce = useAnnounce();
  const { pending, run } = useCalendarAction();
  return changes.map(({ id, heading, lines }) => (
    <AnimatedDetails
      key={id}
      summary={heading}
      className="emd-agentchange"
      summaryClassName="emd-wishes__more"
    >
      <div className="emd-agentchange__body">
        <ul>
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <button
          type="button"
          className="em-btn em-btn--ghost em-btn--sm"
          disabled={pending}
          onClick={() =>
            run(() => undoAgentCalendarChange(id), {
              onSuccess: () => announce({ text: "Kalenderen er slik den var før endringen." }),
              onError: (text) => announce({ text }),
            })
          }
        >
          Angre
        </button>
      </div>
    </AnimatedDetails>
  ));
}
