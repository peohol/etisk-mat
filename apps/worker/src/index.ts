/**
 * apps/worker – planlagt bakgrunnsprosessering (Inngest).
 *
 * I v1 er dette KUN en plassholder. Ingen tilkobling til Inngest, Supabase
 * eller andre eksterne tjenester er satt opp, og ingen nettverkskall gjøres.
 * Workflowene beskriver den planlagte flyten og kaster bevisst feil til de er
 * implementert.
 */
import { workflows } from "./workflows";

export { workflows };
export type { PlannedWorkflow } from "./workflows";

/** Returnerer navnene på de planlagte workflowene. */
export function listPlannedWorkflows(): string[] {
  return workflows.map((workflow) => workflow.name);
}

// Kjøres modulen direkte (f.eks. `pnpm --filter @etisk-mat/worker dev`),
// skriver vi bare ut de planlagte workflowene. Ingen tjenester startes.
if (process.argv[1] && import.meta.url.endsWith(process.argv[1])) {
  console.log("Planlagte workflows (ikke implementert ennå):", listPlannedWorkflows().join(", "));
}
