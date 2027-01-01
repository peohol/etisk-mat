import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROT = resolve(import.meta.dirname, "../..");
const filer = execFileSync("git", ["ls-files", "-co", "--exclude-standard", ".github"], {
  cwd: ROT,
  encoding: "utf8",
})
  .split("\n")
  .filter((fil) => /\.ya?ml$/.test(fil));
const brukt = filer.flatMap((fil) =>
  [
    ...readFileSync(resolve(ROT, fil), "utf8").matchAll(/^\s*(?:-\s+)?["']?uses["']?:\s*(.+)$/gm),
  ].map(([, verdi]) => ({ fil, verdi: verdi.trim() })),
);

// En merkelapp som «v5» kan flyttes til ny kode av den som eier handlingen. En commit-SHA kan ikke det.
describe("handlinger i GitHub Actions", () => {
  it("er festet til en commit, med versjonen i en kommentar", () => {
    const eksterne = brukt.filter(({ verdi }) => !/^["']?\.\//.test(verdi));
    expect(eksterne.length).toBeGreaterThan(0);
    expect(eksterne.filter(({ verdi }) => !/^[\w./-]+@[0-9a-f]{40} # v\d/.test(verdi))).toEqual([]);
  });
});
