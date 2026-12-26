import sharp from "sharp";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { EntityImageCandidate, NewEntityImageCandidate } from "@etisk-mat/domain";
import type { ImageSubjectEntry } from "@/data/image-subjects";
import type { ReceivedImage } from "./chatgpt-image-transfer";

vi.mock("server-only", () => ({}));
const { createImagePort } = await import("./image-port");

const CALLER = { keyId: "k-bil", role: "bilder", label: "ChatGPT" } as const;
const subject = (
  id: string,
  name: string,
  usage = 0,
  type: "ingredient" | "recipe" = "ingredient",
) => ({ type, id, name, usage, context: "" }) satisfies ImageSubjectEntry;
const SUBJECTS = [
  subject("ing-a", "agurk", 2),
  subject("ing-b", "brokkoli", 9),
  subject("ing-c", "chili", 5),
  subject("ing-d", "dill", 1),
  subject("opp-1", "tomatsuppe", 0, "recipe"),
];

function candidate(entityId: string, changes: Partial<EntityImageCandidate> = {}) {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    entityType: "ingredient",
    entityId,
    storagePath: `ingredient/${entityId}/x.webp`,
    altText: "En agurk.",
    width: 1536,
    height: 1024,
    sourceSha256: "a".repeat(64),
    promptVersion: "v1",
    status: "pending",
    submittedAt: "2026-12-26T18:00:00Z",
    decidedAt: null,
    decisionNote: null,
    ...changes,
  } satisfies EntityImageCandidate;
}

let image: ReceivedImage;
beforeAll(async () => {
  const bytes = await sharp({
    create: { width: 1536, height: 1024, channels: 3, background: "#7a9" },
  })
    .png()
    .toBuffer();
  image = { bytes, mimeType: "image/png", width: 1536, height: 1024, sha256: "b".repeat(64) };
});

function setup(
  options: {
    images?: string[];
    pending?: EntityImageCandidate[];
    rejected?: EntityImageCandidate[];
    full?: boolean;
  } = {},
) {
  const stored: Array<{ row: NewEntityImageCandidate; keyId: string }> = [];
  const receive = vi.fn(async () => ({
    ok: true as const,
    image,
    host: "files.oaiusercontent.com",
  }));
  const port = createImagePort({
    loadSubjects: async () => SUBJECTS,
    loadImageKeys: async () => new Set(options.images ?? []),
    receive,
    candidates: {
      list: async (status: EntityImageCandidate["status"]) =>
        (status === "pending" ? options.pending : status === "rejected" ? options.rejected : []) ??
        [],
      submit: async (row: NewEntityImageCandidate, _file: Buffer, keyId: string) => {
        if (options.full) return { ok: false, code: "too_many_pending" };
        stored.push({ row, keyId });
        return { ok: true, id: "c-1", created: true };
      },
    } as never,
  });
  const submit = (changes = {}) =>
    port.submit(CALLER, {
      downloadUrl: "https://files.oaiusercontent.com/x",
      entityId: "ing-b",
      altText: "Et helt brokkolihode.",
      replaceExisting: false,
      ...changes,
    });
  return { port, submit, stored, receive };
}

describe("bildeporten", () => {
  it("lister det som mangler bilde: oppskrifter først, så mest brukt, uten det som venter", async () => {
    const { port } = setup({ images: ["ingredient:ing-c"], pending: [candidate("ing-a")] });
    const all = await port.subjects({ limit: 10 });
    expect(all.items.map((item) => item.name)).toEqual(["tomatsuppe", "brokkoli", "dill"]);
    expect(await port.subjects({ type: "ingredient", limit: 1 })).toMatchObject({
      total: 2,
      items: [{ name: "brokkoli" }],
    });
  });

  it("søk på navn finner også motiver med bilde og med forslag som venter", async () => {
    const { port } = setup({ images: ["ingredient:ing-c"], pending: [candidate("ing-a")] });
    expect((await port.subjects({ query: "CHILI", limit: 5 })).items).toMatchObject([
      { id: "ing-c", hasImage: true, pendingCandidates: 0 },
    ]);
    expect((await port.subjects({ query: "agurk", limit: 5 })).items).toMatchObject([
      { id: "ing-a", hasImage: false, pendingCandidates: 1 },
    ]);
  });

  it("bestillingen har motivets navn og bare dets egne avslag", async () => {
    const { port } = setup({
      rejected: [
        candidate("ing-b", { status: "rejected", decisionNote: "for mørkt" }),
        candidate("ing-b", { status: "rejected", decisionNote: null }),
        candidate("ing-a", { status: "rejected", decisionNote: "feil motiv" }),
      ],
    });
    const [brief, ...rest] = await port.briefs(["ing-b", "ukjent"]);
    expect(rest).toEqual([]);
    expect(brief).toMatchObject({ id: "ing-b", previousRejections: ["for mørkt"] });
    expect(brief!.prompt).toContain("brokkoli");
  });

  it("lagrer bildet som et forslag knyttet til motivet og tilkoblingen", async () => {
    const { submit, stored } = setup();
    expect(await submit()).toMatchObject({
      ok: true,
      value: { candidateId: "c-1", subject: { id: "ing-b" }, width: 1536, height: 1024 },
    });
    expect(stored).toMatchObject([
      {
        keyId: "k-bil",
        row: { entityType: "ingredient", entityId: "ing-b", sourceSha256: "b".repeat(64) },
      },
    ]);
    expect(stored[0]!.row.storagePath).toMatch(/^ingredient\/ing-b\/[0-9a-f-]{36}\.webp$/);
  });

  it("henter ikke fila når motivet er ukjent eller alt har bilde", async () => {
    const { submit, receive, stored } = setup({ images: ["ingredient:ing-b"] });
    expect(await submit({ entityId: "../ond" })).toMatchObject({ ok: false, code: "unknown_id" });
    expect(await submit()).toMatchObject({ ok: false, code: "image_exists" });
    expect(receive).not.toHaveBeenCalled();
    expect(await submit({ replaceExisting: true })).toMatchObject({ ok: true });
    expect(stored).toHaveLength(1);
  });

  it("lagrer ingenting når kontrollsummen ikke stemmer, og sier fra når køen er full", async () => {
    const mismatch = setup();
    expect(await mismatch.submit({ expectedSha256: "c".repeat(64) })).toMatchObject({
      ok: false,
      code: "checksum_mismatch",
    });
    expect(mismatch.stored).toEqual([]);
    expect(await setup({ full: true }).submit()).toMatchObject({
      ok: false,
      code: "too_many_pending",
    });
  });
});
