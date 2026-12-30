import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const folder = new URL("./illustrations/", import.meta.url);
const files = readdirSync(folder);
const component = readFileSync(new URL("./Illustration.tsx", import.meta.url), "utf8");

describe("illustrasjonene", () => {
  it("er alle i bruk, så ingen blir liggende igjen", () => {
    const imported = [...component.matchAll(/"\.\/illustrations\/([^"]+)"/g)].map(
      ([, file]) => file,
    );
    expect(imported.sort()).toEqual([...files].sort());
  });

  it.each(files)("%s har felles format, gjennomsiktig bakgrunn og ingen tekst", (file) => {
    const svg = readFileSync(new URL(file, folder), "utf8");
    expect(svg).toContain('viewBox="0 0 320 240"');
    // Bare fylte flater: ingen tekst, bilder, skript, filtre eller bakgrunn.
    expect(new Set([...svg.matchAll(/<([a-zA-Z]+)/g)].map(([, tag]) => tag))).toEqual(
      new Set(["svg", "g", "path"]),
    );
    expect(svg).toContain('<g id="tegning">');
    expect(svg).not.toContain("undefined");
  });
});
