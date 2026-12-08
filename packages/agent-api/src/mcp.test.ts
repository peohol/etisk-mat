import { describe, expect, it } from "vitest";
import { handleMcpMessage } from "./mcp";
import { fakePorts } from "./dispatch.test";

const KEY = "nokkel-kunnskap-000000000";
const READER = "nokkel-les-0000000000000";

describe("MCP-inngangen", () => {
  it("initialize forhandler protokollversjon og gir instruks", async () => {
    const { ports } = fakePorts();
    const known = await handleMcpMessage(ports, null, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-03-26" },
    });
    expect(known).toMatchObject({
      result: { protocolVersion: "2025-03-26", serverInfo: { name: "etisk-mat" } },
    });
    const unknown = await handleMcpMessage(ports, null, {
      jsonrpc: "2.0",
      id: 2,
      method: "initialize",
      params: { protocolVersion: "1999-01-01" },
    });
    expect(unknown).toMatchObject({ result: { protocolVersion: "2025-06-18" } });
  });

  it("notifikasjoner får ikke svar, batch avvises", async () => {
    const { ports } = fakePorts();
    expect(
      await handleMcpMessage(ports, KEY, { jsonrpc: "2.0", method: "notifications/initialized" }),
    ).toBeNull();
    expect(await handleMcpMessage(ports, KEY, [])).toMatchObject({ error: { code: -32600 } });
  });

  it("tools/list krever gyldig nøkkel og viser bare rollens verktøy", async () => {
    const { ports } = fakePorts();
    expect(
      await handleMcpMessage(ports, null, { jsonrpc: "2.0", id: 1, method: "tools/list" }),
    ).toMatchObject({
      error: { code: -32600 },
    });
    const listed = await handleMcpMessage(ports, READER, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    });
    const names = (
      listed as { result: { tools: Array<{ name: string; inputSchema: unknown }> } }
    ).result.tools.map((tool) => tool.name);
    expect(names).toContain("search");
    expect(names).not.toContain("claim_task");
  });

  it("tools/call går gjennom samme dispatch; avvisning blir isError, ikke protokollfeil", async () => {
    const { ports, claims } = fakePorts();
    const okCall = await handleMcpMessage(ports, KEY, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "claim_task", arguments: { kinds: ["fill_gap"] } },
    });
    expect(okCall).toMatchObject({ result: { isError: false } });
    expect(claims).toEqual([{ keyId: "k-kun", kinds: ["fill_gap"] }]);

    const rejected = await handleMcpMessage(ports, READER, {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "claim_task", arguments: {} },
    });
    expect(rejected).toMatchObject({ result: { isError: true } });
    expect(JSON.stringify(rejected)).toContain("forbidden");
  });

  it("ukjent metode gir -32601", async () => {
    const { ports } = fakePorts();
    expect(
      await handleMcpMessage(ports, KEY, { jsonrpc: "2.0", id: 9, method: "resources/list" }),
    ).toMatchObject({
      error: { code: -32601 },
    });
  });
});
