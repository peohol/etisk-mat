import Link from "next/link";
import type { AgentFillOverview, AgentFillReviewState } from "@/data/agent-fill-overview";
import { EmptyState, Pill } from "../_components/admin-ui";
import type { PillTone } from "../_components/labels";

/**
 * Innsyn i det systemet fyller selv (klima og dyrevelferd, ADR 0177). Redaktøren trenger ikke gjøre noe
 * her; lista viser hva som er lagt inn, om kontrollen har godkjent det, og hva systemet ikke fikk til.
 * Hver rad lenker til ingredienssiden, der redaktøren kan endre verdien selv.
 */

const REVIEW_LABEL: Record<AgentFillReviewState, { label: string; tone: PillTone }> = {
  approved: { label: "Kontrollert og godkjent", tone: "success" },
  awaiting_review: { label: "Venter på kontroll", tone: "info" },
  rejected: { label: "Underkjent og fjernet", tone: "warning" },
};

export function AgentFillOverviewList({
  overview,
  dimensionLabel,
  nameFor,
  hrefFor,
}: {
  overview: AgentFillOverview;
  dimensionLabel: (dimension: string) => string;
  nameFor: (ingredientId: string, fallback: string) => string;
  /** Lenke til kortet på ingredienssiden der verdien kan endres. */
  hrefFor: (row: { ingredientId: string; slug: string | null; dimension: string }) => string;
}) {
  const { filled, stuck, inProgress } = overview;
  if (filled.length === 0 && stuck.length === 0 && inProgress === 0) {
    return <EmptyState>Systemet har ikke fylt noe ennå.</EmptyState>;
  }
  return (
    <div className="space-y-4">
      {inProgress > 0 ? (
        <p className="text-sm text-gray-600">
          {inProgress === 1
            ? "1 mangel er under arbeid akkurat nå."
            : `${inProgress} mangler er under arbeid akkurat nå.`}
        </p>
      ) : null}

      {filled.length > 0 ? (
        <ul className="space-y-2">
          {filled.map((row) => (
            <li key={row.taskId} className="em-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-gray-900">
                  {nameFor(row.ingredientId, row.name)} · {dimensionLabel(row.dimension)}
                </span>
                <Pill tone={REVIEW_LABEL[row.review].tone}>{REVIEW_LABEL[row.review].label}</Pill>
              </div>
              <p className="mt-1 text-sm text-gray-700">{row.choice}</p>
              {row.review === "rejected" && row.reviewReason ? (
                <p className="mt-1 text-sm text-gray-600">
                  Hvorfor det ble fjernet: {row.reviewReason}
                </p>
              ) : null}
              <p className="mt-2 text-sm">
                <Link href={hrefFor(row)} className="font-medium text-green-800 hover:underline">
                  Se eller rett på ingredienssiden →
                </Link>
              </p>
            </li>
          ))}
        </ul>
      ) : null}

      {stuck.length > 0 ? (
        <div>
          <h3 className="text-sm font-semibold text-gray-900">Systemet fant ikke et trygt valg</h3>
          <p className="mt-1 text-sm text-gray-600">
            Her trengs en ny kilde eller en avgjørelse. Trengs det et valg fra deg, kommer det som et
            spørsmål under «Spørsmål til deg».
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {stuck.map((row) => (
              <li key={row.taskId}>
                <Link href={hrefFor(row)} className="text-green-800 hover:underline">
                  {nameFor(row.ingredientId, row.name)} · {dimensionLabel(row.dimension)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
