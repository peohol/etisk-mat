import { existsSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { refetchOrderId } from "@etisk-mat/domain";
import { beforeEach, describe, expect, it } from "vitest";
import { loadCandidate, loadWorkRecipe } from "./fileStores";
import { handleOrderedReruns, type RerunOrder } from "./orderedRerunsCli";

const REVIEWED = "2026-12-26T08:00:00.000Z";
const NOW = "2026-12-26T10:00:00.000Z";

let baseDir: string;

async function writeJson(rel: string, value: unknown) {
  const file = path.join(baseDir, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(value), "utf8");
}

const addCandidate = (id: string, status: string) =>
  writeJson(`candidates/${id}.json`, {
    id,
    status,
    sourceRecordId: "src-test",
    sourceUrl: "https://www.example.com/x",
    fingerprint: `url:example.com/${id}`,
    recipeId: `recipe-${id}`,
    provenanceRunIds: [],
    discoveredAt: REVIEWED,
    statusChangedAt: REVIEWED,
  });

const run = (orders: RerunOrder[], dryRun = false, now = NOW) =>
  handleOrderedReruns(baseDir, {
    dryRun,
    now: () => new Date(now),
    orders: { listSince: async (since) => orders.filter((order) => order.requestedAt >= since) },
  });
const status = async (id: string) => (await loadCandidate(baseDir, id)).status;

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "ordered-reruns-"));
  await addCandidate("c1", "needs_review");
  await writeJson("work/c1/review.response.json", { status: "fail" });
});

describe("handleOrderedReruns", () => {
  it("setter en bestilt oppskrift til vurdering tilbake til skåring, bare én gang per bestilling", async () => {
    const orders = [{ candidateId: "c1", requestedAt: "2026-12-26T09:00:00.000Z" }];
    expect((await run(orders, true)).message).toContain("Ville kjørt");
    expect(await status("c1")).toBe("needs_review");

    expect((await run(orders)).ok).toBe(true);
    expect(await status("c1")).toBe("evidence_gathered");
    // Ikke ferdig før: den føres opp i katalogen som vanlig når den blir godkjent.
    expect((await loadCandidate(baseDir, "c1")).keepsCatalogPlacement).toBeUndefined();
    expect(existsSync(path.join(baseDir, "work/c1/review.response.json"))).toBe(false);

    // Vurdert på nytt etter bestillingen: ingen løkke.
    await writeJson("candidates/c1.json", {
      ...(await loadCandidate(baseDir, "c1")),
      status: "needs_review",
      statusChangedAt: NOW,
    });
    await run(orders);
    expect(await status("c1")).toBe("needs_review");
  });

  it("setter en bestilt ferdig oppskrift tilbake til skåring, bare én gang per bestilling (#764)", async () => {
    await addCandidate("c2", "published");
    await writeJson("work/c2/explain.response.json", { shortText: "68 på miljø" });
    const orders = [{ candidateId: "c2", requestedAt: "2026-12-26T09:00:00.000Z" }];
    await run(orders);
    expect(await status("c2")).toBe("evidence_gathered");
    expect((await loadCandidate(baseDir, "c2")).keepsCatalogPlacement).toBe(true);
    expect(existsSync(path.join(baseDir, "work/c2/explain.response.json"))).toBe(false);

    await writeJson("candidates/c2.json", {
      ...(await loadCandidate(baseDir, "c2")),
      status: "published",
      statusChangedAt: NOW,
    });
    await run(orders);
    expect(await status("c2")).toBe("published");
  });

  it("starter fra oppskriften når arbeidskopien er eldre, så rettelser ikke går tapt (#798)", async () => {
    const recipe = (line: object) => ({
      id: "recipe-c2",
      title: "Tzatziki",
      slug: "tzatziki",
      servings: 2,
      ingredients: [
        { displayQuantity: 5, displayUnit: "g", canonicalQuantity: 5, canonicalUnit: "g", ...line },
      ],
      steps: ["Bland."],
      source: { id: "s", sourceType: "database", title: "Testkilde", retrievedAt: REVIEWED },
      createdAt: REVIEWED,
      updatedAt: REVIEWED,
    });
    const corrected = { ingredientId: "ing-mvt-majones", sourceLines: ["5 g majones"] };
    await addCandidate("c2", "published");
    await writeJson("recipes/recipe-c2.json", { recipe: recipe(corrected), candidateId: "c2" });
    await writeJson("work/c2/recipe.json", recipe({ ingredientId: "ing-majones" }));

    await run([{ candidateId: "c2", requestedAt: "2026-12-26T09:00:00.000Z" }]);
    expect((await loadWorkRecipe(baseDir, "c2"))?.ingredients[0]).toMatchObject(corrected);
  });

  it.each([false, true])(
    "skårer ikke på nytt når bestillingen gjaldt ny henting av kilden (#786, les uendret: %s)",
    async (reread) => {
      const requestedAt = "2026-12-26T09:00:00.000Z";
      const orders = ["c1", refetchOrderId("c1", reread)].map((candidateId) => ({
        candidateId,
        requestedAt,
      }));
      await run(orders);
      expect(await status("c1")).toBe("needs_review");
      // En vanlig bestilling etterpå gjelder.
      await run([...orders, { candidateId: "c1", requestedAt: "2026-12-26T09:30:00.000Z" }]);
      expect(await status("c1")).toBe("evidence_gathered");
    },
  );

  it("rører ikke det som ikke er bestilt, er bestilt for lenge siden eller er holdt tilbake", async () => {
    await addCandidate("c2", "published");
    await addCandidate("c3", "blocked_on_ingredients");
    await run([
      { candidateId: "c3", requestedAt: "2026-12-26T09:00:00.000Z" },
      { candidateId: "submission:s1", requestedAt: "2026-12-26T09:00:00.000Z" },
    ]);
    expect(await status("c1")).toBe("needs_review");
    expect(await status("c2")).toBe("published");
    expect(await status("c3")).toBe("blocked_on_ingredients");

    const old = [{ candidateId: "c1", requestedAt: "2026-12-26T09:00:00.000Z" }];
    await run(old, false, "2026-12-26T21:30:00.000Z");
    expect(await status("c1")).toBe("needs_review");
  });

  it("stopper uten å endre noe når bestillingene ikke kan leses", async () => {
    const result = await handleOrderedReruns(baseDir, {
      orders: {
        listSince: async () => {
          throw new Error("ingen kontakt");
        },
      },
    });
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("ingen kontakt") });
    expect(await status("c1")).toBe("needs_review");
  });
});
