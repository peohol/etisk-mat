import { describe, expect, it } from "vitest";
import { ACTIONS } from "./actions";
import { handleMcpRequest } from "./mcp";
import { fakePorts, KEY_FOR } from "./testPorts";
import type { ImageSubmission, ImageSubmissionOutcome } from "./images";

const SHA = "a".repeat(64);
const SECRET_URL = "https://files.oaiusercontent.com/file-1?sig=hemmelig-signatur";
const FILE = { download_url: SECRET_URL, file_id: "file_1", mime_type: "image/png" };
const SUBMISSION = { file: FILE, id: "ing-brokkoli", altText: "Et helt brokkolihode." };
const STORED: ImageSubmissionOutcome = {
  ok: true,
  value: {
    candidateId: "c-1",
    alreadyReceived: false,
    subject: { id: "ing-brokkoli", type: "ingredient", name: "brokkoli" },
    width: 1536,
    height: 1024,
    received: {
      mimeType: "image/png",
      sizeBytes: 2642413,
      sha256: SHA,
      host: "files.oaiusercontent.com",
    },
  },
};
const IMAGE_ACTIONS = [
  "get_image_brief",
  "list_image_candidates",
  "list_missing_images",
  "submit_image",
];

function setup(outcome: ImageSubmissionOutcome = STORED) {
  const { ports, events } = fakePorts();
  const submissions: Array<ImageSubmission & { keyId: string }> = [];
  ports.images = {
    subjects: async () => ({ total: 0, items: [] }),
    briefs: async (ids) =>
      ids
        .filter((id) => id === "ing-brokkoli")
        .map((id) => ({
          id,
          type: "ingredient",
          name: "brokkoli",
          prompt: "Lag et bilde",
          previousRejections: ["for mørkt"],
        })),
    submit: async ({ keyId }, submission) => {
      submissions.push({ keyId, ...submission });
      return outcome;
    },
    candidates: async () => [],
  };
  const rpc = async (method: string, params?: unknown, key = KEY_FOR.bilder) => {
    const reply = await handleMcpRequest(ports, key, { jsonrpc: "2.0", id: 1, method, params });
    return (reply.body as unknown as { result: Record<string, unknown> }).result;
  };
  const call = (name: string, args: Record<string, unknown>, key?: string) =>
    rpc("tools/call", { name, arguments: args }, key);
  return { rpc, call, events, submissions };
}

describe("bildeverktøyene for ChatGPT", () => {
  it("ChatGPT ser bare de fire bildeverktøyene, og ingen av dem godkjenner bilder", async () => {
    const { tools } = (await setup().rpc("tools/list")) as {
      tools: Array<Record<string, unknown>>;
    };
    expect(tools.map((tool) => tool.name).sort()).toEqual(IMAGE_ACTIONS);
    // En ny handling skal ikke bli tilgjengelig for ChatGPT ved et uhell.
    expect(
      ACTIONS.filter((a) => (a.roles as readonly string[]).includes("bilder"))
        .map((a) => a.name)
        .sort(),
    ).toEqual(IMAGE_ACTIONS);
    const writes = tools.filter(
      (tool) => !(tool.annotations as { readOnlyHint: boolean }).readOnlyHint,
    );
    expect(writes.map((tool) => tool.name)).toEqual(["submit_image"]);
  });

  it("filfeltet beskrives slik OpenAI krever det", async () => {
    const { tools } = (await setup().rpc("tools/list")) as {
      tools: Array<Record<string, unknown>>;
    };
    expect(tools.find((tool) => tool.name === "submit_image")).toMatchObject({
      _meta: { "openai/fileParams": ["file"] },
      outputSchema: { type: "object" },
      inputSchema: {
        required: ["file", "id", "altText"],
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

  it("de andre rollene får verken se eller bruke verktøyene", async () => {
    for (const role of ["les", "kunnskap", "kontroll", "koordinator"] as const) {
      const { rpc, call, submissions } = setup();
      const { tools } = (await rpc("tools/list", undefined, KEY_FOR[role])) as {
        tools: Array<{ name: string; _meta?: unknown; securitySchemes?: unknown }>;
      };
      expect(tools.length).toBeGreaterThan(5);
      expect(
        tools.filter((t) => IMAGE_ACTIONS.includes(t.name) || t._meta || t.securitySchemes),
      ).toEqual([]);
      const refused = await call("submit_image", SUBMISSION, KEY_FOR[role]);
      expect(refused.isError).toBe(true);
      expect(submissions).toEqual([]);
    }
  });

  it("gir en strukturert kvittering, og sender kontrollsum og valg videre", async () => {
    const { call, submissions } = setup();
    const result = await call("submit_image", {
      ...SUBMISSION,
      expectedSha256: SHA.toUpperCase(),
    });
    expect(result).toMatchObject({
      isError: false,
      structuredContent: {
        success: true,
        candidateId: "c-1",
        id: "ing-brokkoli",
        name: "brokkoli",
        status: "pending",
        sha256: SHA,
        sha256Matches: true,
        receivedMimeType: "image/png",
      },
    });
    expect(submissions).toEqual([
      {
        keyId: "k-bil",
        downloadUrl: SECRET_URL,
        entityId: "ing-brokkoli",
        altText: "Et helt brokkolihode.",
        expectedSha256: SHA,
        replaceExisting: false,
      },
    ]);
    expect((await call("submit_image", SUBMISSION)).structuredContent).toMatchObject({
      sha256Matches: null,
    });
  });

  it("logger kvitteringen, men aldri nedlastingsadressen", async () => {
    const { call, events } = setup();
    const result = await call("submit_image", SUBMISSION);
    expect(events.at(-1)).toMatchObject({
      action: "submit_image",
      outcome: "ok",
      detail: { id: "ing-brokkoli", sha256: SHA, sourceHost: "files.oaiusercontent.com" },
    });
    expect(JSON.stringify([events, result])).not.toContain("hemmelig-signatur");
  });

  it("en avvist fil gir feil med årsak og motiv, ikke en kvittering", async () => {
    const { call, events } = setup({
      ok: false,
      code: "host_not_allowed",
      details: { host: "ny-vert.example" },
    });
    const result = await call("submit_image", SUBMISSION);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toBeUndefined();
    expect(events.at(-1)).toMatchObject({
      outcome: "rejected",
      detail: { code: "host_not_allowed", host: "ny-vert.example", id: "ing-brokkoli" },
    });
  });

  it("en filsti i stedet for en fil avvises, og loggen viser feltet uten verdien", async () => {
    const { call, events, submissions } = setup();
    const result = await call("submit_image", { ...SUBMISSION, file: "/mnt/data/brokkoli.png" });
    expect(result.isError).toBe(true);
    expect(submissions).toEqual([]);
    expect(events.at(-1)).toMatchObject({
      detail: { code: "invalid_input", issues: [{ path: "file", code: "invalid_type" }] },
    });
    expect(JSON.stringify(events)).not.toContain("/mnt/data");
  });

  it("bestillingen sier hvilke id-er som er ukjente, og hvorfor forrige forsøk ble avslått", async () => {
    const result = await setup().call("get_image_brief", { ids: ["ing-brokkoli", "finnes-ikke"] });
    expect(result.structuredContent).toMatchObject({
      briefs: [{ id: "ing-brokkoli", previousRejections: ["for mørkt"] }],
      unknownIds: ["finnes-ikke"],
    });
  });
});
