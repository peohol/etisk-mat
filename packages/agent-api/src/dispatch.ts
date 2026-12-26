import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import { ACTIONS, findAction, type ActionResult } from "./actions";
import { hashAgentKey } from "./auth";
import type { AgentApiPorts, Caller } from "./ports";

/** Forespørselen som kommer inn over HTTP/CLI: `{ action, input }`. */
export const AgentApiRequest = z
  .object({
    action: z.string().min(1).max(80),
    input: z.unknown().optional(),
  })
  .strict();

export type AgentApiResponse = ActionResult;

/** HTTP-status per utfall; domeneavvisninger fra køen er 409, resten er 200. */
export function httpStatusFor(response: AgentApiResponse): number {
  if (response.ok) return 200;
  switch (response.code) {
    case "unauthorized":
      return 401;
    case "forbidden":
      return 403;
    case "invalid_request":
    case "invalid_input":
    case "unknown_action":
      return 400;
    case "not_found":
      return 404;
    case "internal_error":
      return 500;
    default:
      return 409;
  }
}

/** Katalogen agenten leser for å vite hvilke handlinger den har og hva de tar imot. */
export function describeActions(role?: Caller["role"]) {
  return ACTIONS.filter(
    (action) => !role || (action.roles as readonly string[]).includes(role),
  ).map((action) => ({
    name: action.name,
    description: action.description,
    roles: action.roles,
    input: toJsonSchema(action.input),
    ...(action.mcp ? { mcp: { ...action.mcp, output: toJsonSchema(action.mcp.output) } } : {}),
  }));
}

function toJsonSchema(schema: z.ZodTypeAny) {
  return zodToJsonSchema(schema, { target: "jsonSchema7", $refStrategy: "none" });
}

async function safeLog(
  ports: AgentApiPorts,
  event: Parameters<AgentApiPorts["audit"]["logEvent"]>[0],
) {
  try {
    await ports.audit.logEvent(event);
  } catch {
    // Logging skal aldri velte selve kallet; feilen synes i serverloggen via kalleren.
  }
}

/**
 * Kjører én handling for en nøkkel. Rekkefølge: nøkkel → handling finnes → rolle → strengt skjema →
 * handler. Alle avvisninger etter at nøkkelen er kjent logges; nøkkelen selv logges aldri.
 */
export async function dispatch(
  ports: AgentApiPorts,
  agentKey: string | null,
  rawRequest: unknown,
): Promise<AgentApiResponse> {
  if (!agentKey) return { ok: false, code: "unauthorized", message: "Mangler agentnøkkel." };
  const caller = await authenticate(ports, agentKey);
  if (!caller)
    return { ok: false, code: "unauthorized", message: "Ukjent eller tilbaketrukket agentnøkkel." };
  return dispatchAs(ports, caller, rawRequest);
}

/** Slår opp en aktiv nøkkel (bare hashen sammenlignes). `null` = mangler, ukjent eller tilbaketrukket. */
export async function authenticate(
  ports: AgentApiPorts,
  agentKey: string | null,
): Promise<Caller | null> {
  if (!agentKey) return null;
  return ports.audit.findCallerByKeyHash(hashAgentKey(agentKey));
}

/**
 * Validerer input. En økt som startet før et felt kom, kjenner ikke typen og sender lister, tall og boolske
 * verdier som JSON-tekst. Feltene som feiler fordi de er tekst, tolkes derfor én gang som JSON, og alt
 * valideres på nytt mot det samme skjemaet.
 */
function parseInput(schema: z.ZodTypeAny, raw: unknown) {
  const first = schema.safeParse(raw);
  if (first.success || typeof raw !== "object" || raw === null || Array.isArray(raw)) return first;
  const retry: Record<string, unknown> = { ...raw };
  let decoded = false;
  for (const issue of first.error.issues) {
    const field = issue.path[0];
    if (issue.code !== "invalid_type" || issue.received !== "string") continue;
    if (issue.path.length !== 1 || typeof field !== "string") continue;
    try {
      retry[field] = JSON.parse(String(retry[field]));
      decoded = true;
    } catch {
      return first;
    }
  }
  if (!decoded) return first;
  const second = schema.safeParse(retry);
  return second.success ? second : first;
}

/** Som `dispatch`, for en kaller som allerede er autentisert (brukes av MCP-inngangen). */
export async function dispatchAs(
  ports: AgentApiPorts,
  caller: Caller,
  rawRequest: unknown,
): Promise<AgentApiResponse> {
  const request = AgentApiRequest.safeParse(rawRequest);
  if (!request.success) {
    return {
      ok: false,
      code: "invalid_request",
      message: "Forespørselen må være { action, input }.",
      details: request.error.issues,
    };
  }
  const { action: name, input: rawInput } = request.data;

  if (name === "describe") {
    return { ok: true, data: describeActions(caller.role) };
  }

  const action = findAction(name);
  const base = { keyId: caller.keyId, taskId: null, action: name };
  if (!action) {
    await safeLog(ports, { ...base, outcome: "rejected", detail: { code: "unknown_action" } });
    return {
      ok: false,
      code: "unknown_action",
      message: `Ukjent handling «${name}». Kall describe for å se handlingene du har.`,
    };
  }
  if (!(action.roles as readonly string[]).includes(caller.role)) {
    await safeLog(ports, { ...base, outcome: "rejected", detail: { code: "forbidden" } });
    return {
      ok: false,
      code: "forbidden",
      message: "Nøkkelen din har ikke lov til denne handlingen.",
    };
  }

  const input = parseInput(action.input, rawInput ?? {});
  if (!input.success) {
    await safeLog(ports, {
      ...base,
      outcome: "rejected",
      // Bare hvilke felt som feilet og hvordan, aldri verdiene.
      detail: {
        code: "invalid_input",
        issues: input.error.issues
          .slice(0, 10)
          .map((issue) => ({ path: issue.path.join("."), code: issue.code })),
      },
    });
    return {
      ok: false,
      code: "invalid_input",
      message: "Ugyldig input. Kall describe for skjemaet.",
      details: input.error.issues,
    };
  }

  try {
    const result = await action.handler(ports, caller, input.data);
    if (!action.loggedByQueue) {
      await safeLog(ports, {
        ...base,
        outcome: result.ok ? "ok" : "rejected",
        detail: { ...action.auditDetail?.(result), ...(result.ok ? {} : { code: result.code }) },
      });
    }
    return result;
  } catch (error) {
    await safeLog(ports, {
      ...base,
      outcome: "error",
      detail: { message: error instanceof Error ? error.message.slice(0, 500) : "ukjent feil" },
    });
    return { ok: false, code: "internal_error", message: "Intern feil. Prøv igjen senere." };
  }
}
