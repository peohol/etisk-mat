import { describe, expect, it } from "vitest";
import { ACTIONS } from "./actions";
import { handleMcpRequest } from "./mcp";
import { fakePorts, KEY_FOR } from "./testPorts";
import type { ImageTransferOutcome } from "./imageUploadTest";

const SHA = "a".repeat(64);
const SECRET_URL = "https://files.oaiusercontent.com/file-1?sig=hemmelig-signatur";
const FILE = { download_url: SECRET_URL, file_id: "file_1", mime_type: "image/png" };
const RECEIVED: ImageTransferOutcome = {
  ok: true,
  image: { mimeType: "image/png", width: 1536, height: 1024, sizeBytes: 2642413, sha256: SHA },
  host: "files.oaiusercontent.com",
};

function setup(outcome: ImageTransferOutcome = RECEIVED) {
  const { ports, events } = fakePorts();
  const urls: string[] = [];
  ports.imageTransfer = {
    receive: async (url) => {
      urls.push(url);
      return outcome;
    },
  };
  const rpc = async (method: string, params?: unknown, key = KEY_FOR.bilder) => {
    const reply = await handleMcpRequest(ports, key, { jsonrpc: "2.0", id: 1, method, params });
    return (reply.body as unknown as { result: Record<string, unknown> }).result;
  };
  const call = (args: Record<string, unknown>, key?: string) =>
    rpc("tools/call", { name: "test_image_upload", arguments: args }, key);
  return { rpc, call, events, urls };
}

describe("test_image_upload", () => {
  it("ChatGPT-nøkkelen ser bare dette verktøyet, med filfeltet slik OpenAI krever det", async () => {
    const { tools } = (await setup().rpc("tools/list")) as {
      tools: Array<Record<string, unknown>>;
    };
    expect(tools.map((tool) => tool.name)).toEqual(["test_image_upload"]);
    expect(tools[0]).toMatchObject({
      _meta: { "openai/fileParams": ["file"] },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      outputSchema: { type: "object" },
      inputSchema: {
        required: ["file"],
        properties: {
          file: {
            type: "object",
            required: ["download_url", "file_id"],
            properties: {
              download_url: { type: "string" },
              file_id: { type: "string" },
              mime_type: { type: "string" },
              file_name: { type: "string" },
            },
          },
        },
      },
    });
  });

  it("de andre rollene får verken se eller bruke verktøyet, og har samme verktøy som før", async () => {
    for (const role of ["les", "kunnskap", "kontroll", "koordinator"] as const) {
      const { tools } = (await setup().rpc("tools/list", undefined, KEY_FOR[role])) as {
        tools: Array<{ name: string; _meta?: unknown }>;
      };
      expect(tools.length).toBeGreaterThan(5);
      expect(tools.some((tool) => tool.name === "test_image_upload" || tool._meta)).toBe(false);
      const refused = await setup().call({ file: FILE }, KEY_FOR[role]);
      expect(refused.isError).toBe(true);
    }
    // En ny handling skal ikke bli tilgjengelig for ChatGPT ved et uhell.
    expect(ACTIONS.filter((a) => (a.roles as readonly string[]).includes("bilder"))).toHaveLength(
      1,
    );
  });

  it("gir strukturert kvittering med riktig referanse-id og sammenlignet kontrollsum", async () => {
    const { call, urls } = setup();
    const result = await call({
      file: FILE,
      referenceId: "brokkoli",
      expectedSha256: SHA.toUpperCase(),
    });
    expect(result).toMatchObject({
      isError: false,
      structuredContent: {
        success: true,
        referenceId: "brokkoli",
        mimeType: "image/png",
        width: 1536,
        height: 1024,
        sizeBytes: 2642413,
        sha256: SHA,
        sha256Matches: true,
        declaredMimeType: "image/png",
        stored: false,
      },
    });
    expect(urls).toEqual([SECRET_URL]);
    expect(
      (await call({ file: FILE, expectedSha256: "b".repeat(64) })).structuredContent,
    ).toMatchObject({ referenceId: null, sha256Matches: false });
    expect((await call({ file: FILE })).structuredContent).toMatchObject({ sha256Matches: null });
  });

  it("logger kvitteringen, men aldri nedlastingsadressen", async () => {
    const { call, events } = setup();
    const result = await call({ file: FILE, referenceId: "brokkoli" });
    expect(events.at(-1)).toMatchObject({
      action: "test_image_upload",
      outcome: "ok",
      detail: { referenceId: "brokkoli", sha256: SHA, sourceHost: "files.oaiusercontent.com" },
    });
    expect(JSON.stringify([events, result])).not.toContain("hemmelig-signatur");
  });

  it("en avvist fil gir feil med årsak og referanse-id, ikke en kvittering", async () => {
    const { call, events } = setup({
      ok: false,
      code: "host_not_allowed",
      details: { host: "ny-vert.example" },
    });
    const result = await call({ file: FILE, referenceId: "gulrot" });
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
    expect(events.at(-1)).toMatchObject({
      outcome: "rejected",
      detail: { code: "host_not_allowed", host: "ny-vert.example", referenceId: "gulrot" },
    });
  });

  it("en filsti i stedet for en fil avvises, og loggen viser feltet uten verdien", async () => {
    const { call, events, urls } = setup();
    const result = await call({ file: "/mnt/data/brokkoli.png" });
    expect(result.isError).toBe(true);
    expect(urls).toEqual([]);
    expect(events.at(-1)).toMatchObject({
      detail: { code: "invalid_input", issues: [{ path: "file", code: "invalid_type" }] },
    });
    expect(JSON.stringify(events)).not.toContain("/mnt/data");
  });
});
