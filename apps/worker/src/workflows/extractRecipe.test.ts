import { describe, expect, it } from "vitest";
import { createStubModelClient } from "@etisk-mat/agents";
import { extractRecipe } from "./extractRecipe";

const TS = "2026-06-12T00:00:00.000Z";
const fixedNow = () => new Date(TS);
let counter = 0;
const seqId = () => `id-${(counter += 1)}`;

const input = {
  rawSourceContent:
    "<html><h1>Red Lentil Stew</h1><p>Serves <b>4</b></p>1 cup red lentils, 2 carrots, diced. Simmer 20 minutes.</html>",
  sourceUrl: "https://example.com/red-lentil-stew",
};

const validExtract = {
  title: "Red Lentil Stew",
  language: "en",
  ingredientLines: ["1 cup red lentils", "2 carrots, diced"],
  steps: ["Rinse the lentils.", "Simmer for 20 minutes."],
  servings: 4,
  servingsText: "Serves 4",
  sourceUrl: "https://example.com/red-lentil-stew",
};

describe("extractRecipe (frakoblet)", () => {
  it("gyldig modell-output → succeeded med validert ExtractedRecipe", async () => {
    const client = createStubModelClient(() => JSON.stringify(validExtract));
    const result = await extractRecipe(input, client, {
      confidence: 0.8,
      sourceIds: ["src-demo"],
      now: fixedNow,
      createId: seqId,
    });

    expect(result.run.runType).toBe("recipe_import");
    expect(result.run.promptVersion?.promptKey).toBe("recipe-extraction");
    expect(result.run.status).toBe("succeeded");
    expect(result.data?.title).toBe("Red Lentil Stew");
    expect(result.data?.language).toBe("en");
  });

  it("«ingen oppskrift»-nødutgang → noRecipe-signal (ADR 0134), ikke data", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({ error: "ingen komplett oppskrift funnet" }),
    );
    const result = await extractRecipe(input, client, { now: fixedNow, createId: seqId });

    // Selve kjøringen er fortsatt needs_review (svaret validerer ikke mot oppskrifts-skjemaet),
    // men nødutgangen gjenkjennes så kalleren kan forkaste rent i stedet for å stå fast.
    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
    expect(result.noRecipe?.message).toBe("ingen komplett oppskrift funnet");
  });

  it("urelatert modell-feilsvar feiltolkes IKKE som nødutgang (Codex P2)", async () => {
    // {"error": "..."} av en ANNEN grunn → ingen noRecipe (kalleren stopper for nytt forsøk, ikke
    // terminal forkastning).
    const client = createStubModelClient(() => JSON.stringify({ error: "kunne ikke lese siden" }));
    const result = await extractRecipe(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
    expect(result.noRecipe).toBeUndefined();
  });

  it("delvis oppskrift med error-felt feiltolkes IKKE som nødutgang (strict)", async () => {
    // Et svar som har BÅDE error og oppskriftsfelt skal falle til ordinær valideringsfeil
    // (stopp for nytt forsøk), ikke forkastes som «ikke en oppskrift».
    const client = createStubModelClient(() =>
      JSON.stringify({ error: "noe gikk galt", title: "Halv oppskrift" }),
    );
    const result = await extractRecipe(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.data).toBeUndefined();
    expect(result.noRecipe).toBeUndefined();
  });

  it("modellen bytter kilde-URL → needs_review (provenance-lås)", async () => {
    const client = createStubModelClient(() =>
      JSON.stringify({ ...validExtract, sourceUrl: "https://example.com/en-annen-side" }),
    );
    const result = await extractRecipe(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("needs_review");
    expect(result.run.outputs[0]?.validationErrors.join(" ")).toContain("sourceUrl");
    expect(result.data).toBeUndefined();
  });

  it("avviser tall som ikke står i kilden (#689)", async () => {
    const run = async (changes: object) => {
      const client = createStubModelClient(() => JSON.stringify({ ...validExtract, ...changes }));
      const result = await extractRecipe(input, client, { now: fixedNow, createId: seqId });
      return result.run.outputs[0]?.validationErrors.join(" ") ?? "";
    };
    expect(await run({ totalTimeMinutes: 35 })).toContain("totalTimeText");
    expect(await run({ steps: ["Simmer for 25 minutes."] })).toContain("25 minutes");
    expect(await run({ ingredientLines: ["3 carrots"] })).toContain("3 carrots");
    expect(await run({})).toBe("");
  });

  it("modellfeil → failed uten data", async () => {
    const client = createStubModelClient(() => {
      throw new Error("leverandør utilgjengelig");
    });
    const result = await extractRecipe(input, client, { now: fixedNow, createId: seqId });

    expect(result.run.status).toBe("failed");
    expect(result.data).toBeUndefined();
  });
});
