import { z } from "zod";

/**
 * MCP over «Streamable HTTP» uten tilstand: hver forespørsel er én JSON-RPC-melding, og svaret er JSON. Vi trenger
 * bare initialize, tools/list, tools/call og ping.
 *
 * Protokollen er felles, verktøyene er det ikke: agent-API-et (`packages/agent-api`) og verktøyene for brukernes
 * egne KI-agenter (`apps/web/src/lib/user-agent`) har hver sin `McpServer` med hver sin innlogging og verktøyliste.
 */

export const SUPPORTED_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;
const LATEST_PROTOCOL_VERSION = SUPPORTED_PROTOCOL_VERSIONS[0];

/** Skjemaet slik KI-tjenesten får se det. Flere av dem godtar `anyOf`, men ikke `oneOf`. */
export const toJsonSchema = (schema: z.ZodType) =>
  z.toJSONSchema(schema, {
    target: "draft-7",
    io: "input",
    override: ({ jsonSchema }) => {
      if (!jsonSchema.oneOf) return;
      jsonSchema.anyOf = jsonSchema.oneOf;
      delete jsonSchema.oneOf;
    },
  });

export interface McpTool {
  name: string;
  description: string;
  inputSchema: unknown;
  title?: string;
  outputSchema?: unknown;
  annotations?: Record<string, unknown>;
  securitySchemes?: unknown;
  _meta?: Record<string, unknown>;
}

export interface McpToolResult {
  /** Teksten modellen leser. */
  text: string;
  /** Settes bare sammen med et `outputSchema`. Mange klienter viser modellen begge deler. */
  structured?: unknown;
  isError: boolean;
}

/** Verktøyene én autentisert kaller har. */
export interface McpServer {
  instructions: string;
  listTools(): Promise<McpTool[]>;
  callTool(name: string, args: Record<string, unknown>): Promise<McpToolResult>;
}

const JsonRpcMessage = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string().min(1),
  params: z.record(z.string(), z.unknown()).optional(),
});

export type JsonRpcResponse =
  | { jsonrpc: "2.0"; id: string | number | null; result: unknown }
  | { jsonrpc: "2.0"; id: string | number | null; error: { code: number; message: string } };

export const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
/** Implementasjonsdefinert serverfeil (JSON-RPC -32000…-32099) for manglende eller ugyldig tilgang. */
export const UNAUTHORIZED = -32001;

export function rpcError(
  id: string | number | null,
  code: number,
  message: string,
): JsonRpcResponse {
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

/** Behandler én JSON-RPC-melding for en autentisert kaller. `null` for notifikasjoner. */
export async function handleMcpMessage(
  server: McpServer,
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
          instructions: server.instructions,
        },
      };
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return { jsonrpc: "2.0", id, result: { tools: await server.listTools() } };
    case "tools/call": {
      const call = ToolCallParams.safeParse(params);
      if (!call.success)
        return rpcError(id, INVALID_PARAMS, "tools/call krever name og arguments.");
      const { text, structured, isError } = await server.callTool(
        call.data.name,
        call.data.arguments ?? {},
      );
      // Avvisninger er verktøyresultater med isError (ikke protokollfeil), så agenten kan rette seg.
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text }],
          ...(structured === undefined ? {} : { structuredContent: structured }),
          isError,
        },
      };
    }
    default:
      return rpcError(id, METHOD_NOT_FOUND, `Ukjent metode «${method}».`);
  }
}
