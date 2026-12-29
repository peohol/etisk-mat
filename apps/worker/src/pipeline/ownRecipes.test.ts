import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadCandidate } from "./fileStores";
import { listOwnRecipeIds, readOwnRecipeText } from "./ownRecipes";
import { readSource } from "./pipelineCli";

const PIPELINE_DIR = fileURLToPath(new URL("../../../../data/pipeline", import.meta.url));
const LASAGNE = "e3f7502e-7586-44b0-bb6f-fc7d8651c468";

describe("svarene i data/pipeline/own-recipes", async () => {
  const ids = await listOwnRecipeIds(PIPELINE_DIR);
  const read = async (id: string) =>
    readOwnRecipeText(PIPELINE_DIR, await loadCandidate(PIPELINE_DIR, id));

  it("kan brukes av neste kjøring slik de er", async () => {
    const wrong = [];
    for (const id of ids) {
      const result = await read(id);
      if (result && "problems" in result)
        wrong.push(...result.problems.map((text) => `${id}: ${text}`));
    }
    expect(wrong).toEqual([]);
  });

  // Ellers ville den første teksten eller et brukt svar vært endret i ettertid, uten et nytt svar.
  it("bygger på teksten oppskriften ble lest fra", async () => {
    for (const id of ids) {
      const result = await read(id);
      const source = await readSource(PIPELINE_DIR, id);
      expect(
        result && "versions" in result && result.versions.map((text) => text.trim()),
        id,
      ).toContain(source?.trim());
    }
  });

  it("gir lasagnen mengdene eieren har oppgitt (#978)", async () => {
    const result = await read(LASAGNE);
    const lines = result && "text" in result ? result.text.split("\n") : [];
    for (const line of [
      "* 300 g vegansk kjøttdeig",
      "* 1 bunt basilikum",
      "* 50 ml olivenolje til steking",
      "* 200 g revet mozzarella",
    ]) {
      expect(lines).toContain(line);
    }
    // Saltet i begge sausene, også der kilden sa 1 ts.
    expect(lines.filter((line) => /salt$/iu.test(line))).toEqual([
      "* 1/2 ts salt",
      "* 1/2 ts salt",
    ]);
    expect(lines.some((line) => line.startsWith("* 16 lasagneplater"))).toBe(true);
  });

  it("gjelder bare eierens egne oppskrifter", async () => {
    expect(
      await readOwnRecipeText(PIPELINE_DIR, {
        id: LASAGNE,
        sourceRecordId: "src-wikibooks-cookbook",
      }),
    ).toEqual({ problems: [expect.stringContaining("egne oppskrifter")] });
  });
});
