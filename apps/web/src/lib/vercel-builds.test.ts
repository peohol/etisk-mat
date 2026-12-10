import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Hvilke grener Vercel bygger automatisk (ADR 0186). Reglene står bare i `apps/web/vercel.json`
 * (`git.deploymentEnabled`, Vercel-prosjektets rotmappe er `apps/web`); testen tolker dem slik
 * Vercel gjør: minimatch-mønstre, og treffer en gren flere mønstre, bygges den når ett av dem er `true`.
 */
const vercel = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8")) as {
  git?: { deploymentEnabled?: Record<string, boolean> | boolean };
  ignoreCommand?: string;
};
const rules = vercel.git?.deploymentEnabled;

function asRegex(pattern: string): RegExp {
  const parts = pattern
    .split(/(\*\*|\*)/)
    .map((p) => (p === "**" ? ".*" : p === "*" ? "[^/]*" : p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")));
  return new RegExp(`^${parts.join("")}$`);
}

function deploysAutomatically(branch: string): boolean {
  if (typeof rules !== "object") return rules !== false;
  const hits = Object.entries(rules).filter(([pattern]) => asRegex(pattern).test(branch));
  return hits.length === 0 || hits.some(([, enabled]) => enabled);
}

describe("automatiske Vercel-bygg", () => {
  it("vercel.json har grenregler som objekt og ingen ignoreCommand", () => {
    expect(typeof rules).toBe("object");
    expect(vercel.ignoreCommand).toBeUndefined();
  });

  it("main bygges alltid (produksjon)", () => {
    expect(deploysAutomatically("main")).toBe(true);
  });

  it("forhåndsvisning bygges bare fra grener under forhandsvisning/", () => {
    expect(deploysAutomatically("forhandsvisning/admin-sporsmal")).toBe(true);
    expect(deploysAutomatically("forhandsvisning/a/b")).toBe(true);
  });

  it("agentenes og andre arbeidsgrener bygges ikke, heller ikke med åpen PR", () => {
    for (const branch of [
      "claude/project-thread-87utn8",
      "claude/festive-heisenberg-st3dj0",
      "claude/mcp-connector-oauth-fix",
      "codex/fiks",
      "dependabot/npm_and_yarn/next-15.2.0",
      "mainline",
      "forhandsvisning",
    ]) {
      expect(deploysAutomatically(branch), branch).toBe(false);
    }
  });
});
