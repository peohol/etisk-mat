import { z } from "zod";
import type { describeActions} from "./dispatch";
import { dispatch } from "./dispatch";
import type { AgentApiPorts } from "./ports";

/**
 * MCP-inngangen til agent-API-et (ADR 0177): samme handlingsliste som `POST /api/agent`, eksponert som
 * MCP-verktøy over «Streamable HTTP» uten tilstand (hver forespørsel står alene; svar som JSON).
 * Håndskrevet JSON-RPC som i Nanomol – vi trenger bare initialize, tools/list, tools/call og ping.
 *
 * Transportuavhengig: ruten i web-appen leser body/nøkkel og sender svaret videre.
 */

export const SUPPORTED_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;
const LATEST_PROTOCOL_VERSION = SUPPORTED_PROTOCOL_VERSIONS[0];

const SERVER_INSTRUCTIONS = [
  "Etisk mat – agent-API for kunnskapsarbeid (ADR 0177).",
  "Start med overview. Søk (search) før du oppretter noe, så du ikke lager duplikater.",
  "Ta én oppgave av gangen med claim_task, forleng med heartbeat_task, og avslutt med complete_task eller release_task med en ærlig grunn og hva du prøvde.",
  "Tall (næring, miljø, pris, dyrevelferd) kommer alltid fra kildene via koden, aldri fra deg. Du tolker tekst, velger fremgangsmåte og begrunner.",
  "Arbeidsinstruks: docs/prosjekter/kunnskap.md på main i peohol/etisk-mat.",
].join("\n");

const JsonRpcId = z.union([z.string(), z.number()]);
const JsonRpcMessage = z.object({
  jsonrpc: z.literal("2.0"),
  id: JsonRpcId.optional(),
  method: z.string().min(1),
  params: z.record(z.string(), z.unknown()).optional(),
});

type JsonRpcResponse =
  | { jsonrpc: "2.0"; id: string | number | null; result: unknown }
  | { jsonrpc: "2.0"; id: string | number | null; error: { code: number; message: string } };

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;

function rpcError(id: string | number | null, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function negotiateProtocolVersion(requested: unknown): string {
  return typeof requested === "string" &&
    (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
    ? requested
    : LATEST_PROTOCOL_VERSION;
}

const ToolCallParams = z.object({
  name: z.string().min(1),
  arguments: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Behandler én JSON-RPC-melding. Returnerer `null` for notifikasjoner (ingen svar; ruten gir 202).
 * Nøkkelen kontrolleres for verktøykall og verktøylisten, slik at en klient uten gyldig nøkkel ikke
 * får vite noe utover at serveren finnes.
 */
export async function handleMcpMessage(
  ports: AgentApiPorts,
  agentKey: string | null,
  raw: unknown,
): Promise<JsonRpcResponse | null> {
  if (Array.isArray(raw)) {
    return rpcError(null, INVALID_REQUEST, "Batch-forespørsler støttes ikke.");
  }
  const parsed = JsonRpcMessage.safeParse(raw);
  if (!parsed.success) return rpcError(null, INVALID_REQUEST, "Ugyldig JSON-RPC-melding.");
  const { id, method, params } = parsed.data;
  if (id === undefined) return null; // Notifikasjon (f.eks. notifications/initialized).

  switch (method) {
    case "initialize":
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: negotiateProtocolVersion(params?.protocolVersion),
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "etisk-mat", version: "0.1.0" },
          instructions: SERVER_INSTRUCTIONS,
        },
      };
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list": {
      // `describe` via dispatch gir både nøkkelkontroll og rollefiltrering.
      const described = await dispatch(ports, agentKey, { action: "describe" });
      if (!described.ok) return rpcError(id, INVALID_REQUEST, described.message);
      const tools = (described.data as ReturnType<typeof describeActions>).map((action) => ({
        name: action.name,
        description: action.description,
        inputSchema: action.input,
      }));
      return { jsonrpc: "2.0", id, result: { tools } };
    }
    case "tools/call": {
      const call = ToolCallParams.safeParse(params);
      if (!call.success)
        return rpcError(id, INVALID_PARAMS, "tools/call krever name og arguments.");
      const result = await dispatch(ports, agentKey, {
        action: call.data.name,
        input: call.data.arguments ?? {},
      });
      // Avvisninger er verktøyresultater med isError (ikke protokollfeil), så agenten kan rette seg.
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          isError: !result.ok,
        },
      };
    }
    default:
      return rpcError(id, METHOD_NOT_FOUND, `Ukjent metode «${method}».`);
  }
}

export { PARSE_ERROR };
