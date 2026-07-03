import { z } from "zod";
import { Id, IsoDateTime } from "./common";
import {
  ReviewResolutionAction,
  type ReviewIssue,
  type ReviewResolution,
} from "./reviewIssue";
import { reviewIssueGateLabel } from "./reviewIssueDetection";

/**
 * Admin-beskjeder til NESTE pipeline-kjøring (ADR 0159).
 *
 * Når admin avgjør et review-problem kan hun skrive en fritekst-beskjed («del løken i tynnere
 * skiver», «ikke bruk stavmikser her»). Beskjeden lagres på resolusjonen (`notes`) i Supabase, og
 * `apply-review-issues` materialiserer den som et fil-artefakt (`instructions/<candidateId>.json`)
 * som KI-stegene (veiledede steg/utstyr + skeptiker) leser og fletter inn i promptene ved neste
 * kjøring. Slik når admins veiledning faktisk agentene – før ADR 0159 ble `notes` aldri konsumert.
 *
 * Beskjedene er VEILEDNING til tolkningsstegene, aldri fakta: numeriske verdier hentes fortsatt
 * kun fra deterministiske kilder (CLAUDE.md prinsipp 9).
 */
export const ReviewAgentInstruction = z.object({
  /** ReviewIssue-id-en beskjeden hører til (tekst-referanse, ikke FK). */
  issueId: Id,
  /** Handlingen resolusjonen hadde (kontekst for hvor «sterk» beskjeden er). */
  action: ReviewResolutionAction,
  /** Selve beskjeden fra admin, i klartekst. */
  instruction: z.string().min(1),
  /** Kort menneskelesbar kontekst (issue-etiketten), så agenten vet hva beskjeden gjelder. */
  context: z.string().min(1).optional(),
  /** Når beskjeden ble avgitt (resolusjonens `updatedAt`). */
  recordedAt: IsoDateTime,
});
export type ReviewAgentInstruction = z.infer<typeof ReviewAgentInstruction>;

/**
 * Bygger agent-beskjedene fra admins resolusjoner: én per resolusjon med `notes`, uansett handling
 * (også `dismiss` – «hvorfor dette ikke er et problem» er nyttig kontekst for neste kjøring).
 * Issue-etiketten bakes inn som `context` når issuet finnes. Ren funksjon; rekkefølgen følger input.
 */
export function agentInstructionsFromResolutions(
  resolutions: readonly ReviewResolution[],
  issues: readonly ReviewIssue[],
): ReviewAgentInstruction[] {
  const issueById = new Map(issues.map((issue) => [issue.id, issue]));
  const instructions: ReviewAgentInstruction[] = [];
  for (const resolution of resolutions) {
    const instruction = resolution.notes?.trim();
    if (instruction === undefined || instruction.length === 0) continue;
    const issue = issueById.get(resolution.issueId);
    instructions.push(
      ReviewAgentInstruction.parse({
        issueId: resolution.issueId,
        action: resolution.action,
        instruction,
        ...(issue ? { context: reviewIssueGateLabel(issue) } : {}),
        recordedAt: resolution.updatedAt,
      }),
    );
  }
  return instructions;
}

/**
 * Formaterer beskjedene som prompt-linjer («Kontekst: beskjed»), deduplisert på eksakt tekst.
 * Ren funksjon – delt av utstyrs-/steg-prompten og skeptiker-evidenspakken.
 */
export function formatAgentInstructionLines(
  instructions: readonly ReviewAgentInstruction[],
): string[] {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const item of instructions) {
    const line = item.context ? `${item.context}: ${item.instruction}` : item.instruction;
    if (seen.has(line)) continue;
    seen.add(line);
    lines.push(line);
  }
  return lines;
}
