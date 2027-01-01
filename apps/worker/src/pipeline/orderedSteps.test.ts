import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  detectRecipeShapeReviewIssues,
  stepsOrderId,
  type Recipe,
  type ReviewIssue,
} from "@etisk-mat/domain";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadCandidate } from "./fileStores";
import { createFrikadellerPipeline, FRIKADELLER } from "./frikadellerFixture";
import { handleOrderedReruns } from "./orderedRerunsCli";
import { listOutdatedSteps } from "./orderedSteps";
import { handleSubmit } from "./pipelineCli";
import { stepDraftPath } from "./stepDrafts";

/** Kjører en ekte, ferdig oppskrift fra faste testdata. */
describe("bestilling av bare nye steg", () => {
  const { recipeId, candidateId: id } = FRIKADELLER;
  const steps = [
    "Finhakk løken og eventuelt hvitløken.",
    "Bland kjøttet, egget, løken, eventuell hvitløk og brødsmulene med pepper, salt og persille i en stor bolle.",
    "Form farsen til små, flate kaker, og legg dem på et fat.",
    "Stek kakene i rikelig med smør i en varm stekepanne til de er gjennomstekt.",
  ];
  const kinds = ["prep", "combine", "combine", "cook"];
  let baseDir: string;
  let requestedAt: string;
  let now: Date;

  const file = (...parts: string[]) => path.join(baseDir, ...parts);
  const readJson = async (...parts: string[]) => JSON.parse(await readFile(file(...parts), "utf8"));
  const recipe = async (): Promise<Recipe> =>
    (await readJson("recipes", `${recipeId}.json`)).recipe;
  const status = async () => (await loadCandidate(baseDir, id)).status;

  beforeEach(async () => {
    baseDir = await createFrikadellerPipeline();
    // Som om oppskriften ble ferdig før bestillingen, uansett når den ble kjørt.
    const { statusChangedAt } = await loadCandidate(baseDir, id);
    requestedAt = new Date(Date.parse(statusChangedAt) + 60_000).toISOString();
    now = new Date(Date.parse(statusChangedAt) + 120_000);
  });
  afterEach(() => rm(baseDir, { recursive: true, force: true }));

  const writeDraft = (draft: object = {}) =>
    writeFile(
      stepDraftPath(baseDir, recipeId),
      JSON.stringify({
        recipeId,
        steps,
        restore: [{ ingredientId: "ing-mvt-hvitlok", sourceLine: "Minced garlic (optional)" }],
        ...draft,
      }),
    );
  // Låsraden og bestillingen lagres sammen, slik nettstedet gjør det.
  const order = (dryRun = false) =>
    handleOrderedReruns(baseDir, {
      dryRun,
      now: () => now,
      orders: {
        listSince: async () =>
          [id, stepsOrderId(id)].map((candidateId) => ({ candidateId, requestedAt })),
      },
    });
  const submit = async (step: "equip" | "review", response: object) => {
    await writeFile(file("work", id, `${step}.response.json`), JSON.stringify(response));
    return handleSubmit(id, step, baseDir, { now: () => now });
  };
  const equipResponse = async (texts: readonly string[]) => {
    const positions = (await recipe()).ingredients.map((_, index) => index);
    return {
      status: "needs_review",
      confidence: 0.9,
      steps: texts.map((text, index) => ({
        id: `s-${index}`,
        order: index,
        kind: kinds[index],
        text,
        ingredientRefs:
          index === 1 ? positions.map((position) => ({ recipeIngredientPosition: position })) : [],
        equipment: [["kniv", "skjærefjøl"], ["stor bolle"], ["fat"], ["stekepanne", "stekespade"]][
          index
        ],
        sensoryCue: "Kakene er klare.",
      })),
    };
  };

  it("bruker teksten i utkastet ordrett og går gjennom kontrollen med de samme skårene", async () => {
    await writeDraft();
    const scores = await readFile(file("scores", `${id}.json`), "utf8");
    const explanation = await readFile(file("explanations", `${id}.json`), "utf8");

    expect((await order(true)).message).toContain("Ville skrevet bare stegene på nytt");
    expect(await status()).toBe("published");

    expect((await order()).message).toContain("Skriver bare stegene på nytt (→ explained): 1");
    expect(await loadCandidate(baseDir, id)).toMatchObject({
      status: "explained",
      keepsCatalogPlacement: true,
    });
    expect((await recipe()).steps).toEqual(steps);
    const restored = (await recipe()).ingredients.at(-1)!;
    expect(restored).toMatchObject({ ingredientId: "ing-mvt-hvitlok", optional: true });
    // Ingen ny sak på linjen, så den gamle avgjørelsen om å ta den ut brukes ikke igjen.
    expect(detectRecipeShapeReviewIssues(id, [restored], now.toISOString())).toEqual([]);
    expect(existsSync(stepDraftPath(baseDir, recipeId))).toBe(false);
    expect(existsSync(file("work", id, "equip.response.json"))).toBe(false);
    expect(existsSync(file("work", id, "explain.response.json"))).toBe(true);
    expect(await readFile(file("work", id, "equip.prompt.md"), "utf8")).toContain(
      "uten å endre\nteksten",
    );
    // Kommandoen kan gjentas.
    expect((await order()).message).toContain("Ingen bestilte oppskrifter");

    const changed = await submit(
      "equip",
      await equipResponse([...steps.slice(0, 3), "Stek kakene i smør."]),
    );
    expect(changed.ok).toBe(false);
    expect(await status()).toBe("explained");

    expect(await submit("equip", await equipResponse(steps))).toMatchObject({ ok: true });
    const written = (await recipe()).structuredSteps!.filter(({ kind }) => !/^gather/u.test(kind));
    expect(written.map(({ text }) => text)).toEqual(steps);
    expect(written.every(({ sensoryCue }) => sensoryCue === undefined)).toBe(true);

    expect(await submit("review", { status: "pass" })).toMatchObject({ ok: true });
    // Næring og vekt fra databasen er ikke med i testen, og testdataene er fra før porsjonene ble vurdert. Ingenting ved
    // stegene stopper retten.
    const { issues } = await readJson("issues", `${id}.json`);
    const open = (issues as ReviewIssue[]).filter((issue) => issue.status === "open");
    const aboutSteps = open.filter(
      ({ kind }) => !kind.startsWith("missing_") && kind !== "unreviewed_portions",
    );
    expect(aboutSteps).toEqual([]);
    expect(open.map(({ kind }) => kind)).not.toContain("missing_equipment");
    expect(await readFile(file("scores", `${id}.json`), "utf8")).toBe(scores);
    expect(await readFile(file("explanations", `${id}.json`), "utf8")).toBe(explanation);
    now = new Date(now.getTime() + 60_000);
    expect((await order()).message).toContain("Ingen bestilte oppskrifter");
  });

  it("viser hvilke oppskrifter som har steg etter de gamle reglene", async () => {
    const run = (version: string) =>
      writeFile(
        file("runs", "run-steg.json"),
        JSON.stringify({
          id: "run-steg",
          runType: "guided_step_generation",
          status: "succeeded",
          createdBy: "agent",
          startedAt: requestedAt,
          outputHash: "fnv1a-test",
          promptVersion: { promptKey: "guided-step-generation", version },
        }),
      );
    await mkdir(file("runs"), { recursive: true });
    await writeFile(
      file("candidates", `${id}.json`),
      JSON.stringify({ ...(await loadCandidate(baseDir, id)), provenanceRunIds: ["run-steg"] }),
    );
    await run("0.9.0");
    expect(await listOutdatedSteps(baseDir)).toEqual([`${id}  ${recipeId} (published)`]);
    await writeDraft();
    expect(await listOutdatedSteps(baseDir)).toEqual([
      `${id}  ${recipeId} (published, har utkast)`,
    ]);
    await run("0.12.0");
    expect(await listOutdatedSteps(baseDir)).toEqual([]);
  });

  it("lar agenten skrive stegene når det ikke ligger et utkast", async () => {
    const before = await recipe();
    await order();
    expect(await status()).toBe("explained");
    expect((await recipe()).ingredients).toEqual(before.ingredients);
    const prompt = await readFile(file("work", id, "equip.prompt.md"), "utf8");
    expect(prompt).toContain("dyktig norsk kokebokforfatter");
  });

  it("skriver stegene også når en godkjenning publiserte oppskriften tidligere i kjøringen", async () => {
    await writeFile(
      file("candidates", `${id}.json`),
      JSON.stringify({
        ...(await loadCandidate(baseDir, id)),
        statusChangedAt: new Date(Date.parse(requestedAt) + 60_000).toISOString(),
      }),
    );
    await order();
    expect(await status()).toBe("explained");
  });

  it("legger inn utkastet når oppskriften alt er på vei gjennom kjøringen", async () => {
    await writeDraft();
    await writeFile(
      file("candidates", `${id}.json`),
      JSON.stringify({ ...(await loadCandidate(baseDir, id)), status: "evidence_gathered" }),
    );
    await order();
    expect(await status()).toBe("evidence_gathered");
    expect((await recipe()).steps).toEqual(steps);
  });

  it("lar oppskriften stå og sier hvorfor når utkastet er feil eller skårene mangler", async () => {
    await writeDraft({ steps: ["Stek kakene i 45 minutter."] });
    const wrong = await order();
    expect(wrong.message).toContain("Kan ikke skrive stegene på nytt: 1");
    expect(wrong.message).toContain("45 minutter");
    expect(await status()).toBe("published");

    await writeDraft();
    await rm(file("scores", `${id}.json`));
    expect((await order()).message).toContain("må skåres på nytt");
    expect(await status()).toBe("published");
    expect(existsSync(stepDraftPath(baseDir, recipeId))).toBe(true);
  });

  it("skriver stegene på nytt én gang når kontrollen finner en tungvint arbeidsflyt", async () => {
    await order();
    const finding = "Steg 2: Løken må hakkes mens kjøttet alt ligger i pannen.";
    const review = {
      status: "pass_with_warnings",
      noncriticalFindings: [{ category: "arbeidsflyt", detail: finding }],
    };
    expect(await submit("equip", await equipResponse(steps))).toMatchObject({ ok: true });
    const returned = await submit("review", review);
    expect(returned).toMatchObject({ ok: true });
    expect(returned.message).toContain("STEGENE SKRIVES PÅ NYTT");
    expect(await status()).toBe("explained");
    expect(existsSync(file("work", id, "equip.response.json"))).toBe(false);
    expect(existsSync(file("work", id, "review.response.json"))).toBe(false);
    const prompt = await readFile(file("work", id, "equip.prompt.md"), "utf8");
    expect(prompt).toContain(finding);
    expect(prompt).toContain(steps[2]);

    // Andre gang går oppskriften videre, og funnet følger med i meldingen.
    expect(await submit("equip", await equipResponse(steps))).toMatchObject({ ok: true });
    const second = await submit("review", review);
    expect(second.message).toContain(finding);
    expect(["published", "needs_review"]).toContain(await status());

    // En ny bestilling er et nytt utgangspunkt.
    now = new Date(Date.now() + 60_000);
    requestedAt = now.toISOString();
    expect((await order()).message).toContain("(→ explained): 1");
    expect(await readFile(file("work", id, "equip.prompt.md"), "utf8")).not.toContain(finding);
  });

  it("skriver aldri om et ferdig utkast, men sier fra om funnene", async () => {
    await writeDraft();
    await order();
    await submit("equip", await equipResponse(steps));
    const result = await submit("review", {
      status: "pass_with_warnings",
      noncriticalFindings: [{ category: "arbeidsflyt", detail: "Steg 1 er for langt." }],
    });
    expect(result.message).toContain("Steg 1 er for langt.");
    expect(["published", "needs_review"]).toContain(await status());
    expect((await recipe()).steps).toEqual(steps);
  });
});
