import { describe, expect, it } from "vitest";
import { handleMcpRequest } from "./mcp";
import { fakePorts } from "./testPorts";

const KEY = "nokkel-kunnskap-000000000";
const READER = "nokkel-les-0000000000000";
const UNKNOWN = "nokkel-finnes-ikke-00000";

describe("MCP-inngangen", () => {
  it("manglende eller ukjent nøkkel gir 401 for alle metoder, også initialize og ping", async () => {
    const { ports } = fakePorts();
    for (const key of [null, UNKNOWN]) {
      for (const method of ["initialize", "ping", "tools/list", "tools/call"]) {
        const outcome = await handleMcpRequest(ports, key, { jsonrpc: "2.0", id: 1, method });
        expect(outcome.status).toBe(401);
        expect(outcome.body).toMatchObject({ error: { code: -32001 } });
      }
      // Også notifikasjoner avvises, så klienten ikke tror økten er i orden.
      expect(
        (
          await handleMcpRequest(ports, key, {
            jsonrpc: "2.0",
            method: "notifications/initialized",
          })
        ).status,
      ).toBe(401);
    }
  });

  it("initialize forhandler protokollversjon og gir instruks", async () => {
    const { ports } = fakePorts();
    const known = await handleMcpRequest(ports, KEY, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-03-26" },
    });
    expect(known).toMatchObject({
      status: 200,
      body: { result: { protocolVersion: "2025-03-26", serverInfo: { name: "etisk-mat" } } },
    });
    const unknown = await handleMcpRequest(ports, KEY, {
      jsonrpc: "2.0",
      id: 2,
      method: "initialize",
      params: { protocolVersion: "1999-01-01" },
    });
    expect(unknown).toMatchObject({ body: { result: { protocolVersion: "2025-06-18" } } });
  });

  it("notifikasjoner gir 202 uten svar, batch avvises", async () => {
    const { ports } = fakePorts();
    expect(
      await handleMcpRequest(ports, KEY, { jsonrpc: "2.0", method: "notifications/initialized" }),
    ).toEqual({ status: 202, body: null });
    expect(await handleMcpRequest(ports, KEY, [])).toMatchObject({
      status: 200,
      body: { error: { code: -32600 } },
    });
  });

  it("tools/list viser bare rollens verktøy", async () => {
    const { ports } = fakePorts();
    const listed = await handleMcpRequest(ports, READER, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    });
    const names = (
      listed.body as { result: { tools: Array<{ name: string; inputSchema: unknown }> } }
    ).result.tools.map((tool) => tool.name);
    expect(names).toContain("search");
    expect(names).not.toContain("claim_task");
  });

  it("verktøyskjemaene bruker anyOf, som alle KI-tjenestene godtar, ikke oneOf", async () => {
    const { ports } = fakePorts();
    const listed = JSON.stringify(
      await handleMcpRequest(ports, KEY, { jsonrpc: "2.0", id: 1, method: "tools/list" }),
    );
    expect(listed).toContain('"anyOf"');
    expect(listed).not.toContain('"oneOf"');
  });

  it("tools/call går gjennom samme dispatch; avvisning blir isError, ikke protokollfeil", async () => {
    const { ports, claims } = fakePorts();
    const okCall = await handleMcpRequest(ports, KEY, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "claim_task", arguments: { kinds: ["fill_gap"] } },
    });
    expect(okCall).toMatchObject({ status: 200, body: { result: { isError: false } } });
    expect(claims).toEqual([{ keyId: "k-kun", kinds: ["fill_gap"] }]);

    const rejected = await handleMcpRequest(ports, READER, {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "claim_task", arguments: {} },
    });
    expect(rejected).toMatchObject({ status: 200, body: { result: { isError: true } } });
    expect(JSON.stringify(rejected)).toContain("forbidden");
  });

  it("ukjent metode gir -32601", async () => {
    const { ports } = fakePorts();
    expect(
      await handleMcpRequest(ports, KEY, { jsonrpc: "2.0", id: 9, method: "resources/list" }),
    ).toMatchObject({ body: { error: { code: -32601 } } });
  });
});
