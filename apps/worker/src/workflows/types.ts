/**
 * Beskrivelse av en planlagt bakgrunns-workflow.
 *
 * I v1 er `run` en bevisst plassholder som kaster feil. Når Inngest og
 * Supabase kobles på, skal disse erstattes av reelle steg-baserte funksjoner.
 */
export interface PlannedWorkflow {
  /** Stabilt navn/id for workflowen. */
  name: string;
  /** Kort beskrivelse av den planlagte flyten (norsk bokmål). */
  description: string;
  /** Plassholder – kaster til workflowen er implementert. */
  run: () => Promise<void>;
}
