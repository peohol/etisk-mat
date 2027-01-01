import type { ReactNode } from "react";
import type { RecipeVisibilityAuditEntry } from "@etisk-mat/domain";
import { AnimatedDetails } from "@/components/AnimatedDetails";
import { fmtDate } from "@/lib/format-date";
import { FormBusyIndicator } from "../../_components/FormBusyIndicator";

/** Skjul oppskriften, eller vis den igjen (#612). Valget kan alltid gjøres om, så det spørres ikke om bekreftelse. */
export function VisibilityButton({
  action,
  candidateId,
  hiddenAt,
  hint,
  children,
}: {
  action: (formData: FormData) => Promise<void>;
  candidateId: string;
  /** Skjulingen siden viser. Er oppskriften skjult på nytt etterpå, blir den stående skjult. */
  hiddenAt?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <form action={action} className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
      <input type="hidden" name="candidateId" value={candidateId} />
      {hiddenAt ? <input type="hidden" name="hiddenAt" value={hiddenAt} /> : null}
      <FormBusyIndicator />
      <button type="submit" className="em-btn em-btn--ghost em-btn--sm">
        {children}
      </button>
      {hint ? <span className="text-xs">{hint}</span> : null}
    </form>
  );
}

const EVENT_LABEL: Record<RecipeVisibilityAuditEntry["event"], string> = {
  hidden: "Skjult",
  restored: "Vist igjen",
  deleted: "Slettet permanent",
};

/** Hvem som har skjult eller vist oppskriften, og når. Nyeste først. */
export function VisibilityHistory({ entries }: { entries: readonly RecipeVisibilityAuditEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <AnimatedDetails
      className="mt-3 text-sm text-gray-600"
      summaryClassName="cursor-pointer text-gray-700"
      summary="Historikk for synligheten"
    >
      <ul className="mt-1 space-y-1">
        {entries.map(({ id, event, recordedAt, reviewedBy, note }) => (
          <li key={id} className="break-words">
            {fmtDate(recordedAt)}: {EVENT_LABEL[event]}
            {reviewedBy ? ` av ${reviewedBy}` : ""}
            {note ? `. ${note}` : ""}
          </li>
        ))}
      </ul>
    </AnimatedDetails>
  );
}
