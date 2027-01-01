import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  checkAdrFiles,
  findDanglingReferences,
  isNewAdrId,
  newAdrId,
  osloDateStamp,
  parseAdrFileName,
  slugify,
} from "./adrId";
import { ADR_DIR, REPO_ROOT, createAdr, listAdrFileNames } from "./fsAdr";

describe("ADR-ID", () => {
  it("lager ÅÅÅÅMMDD-xxxx med Oslo-dato", () => {
    // 23:30 UTC 31.12 er 1. januar i Oslo.
    const now = new Date("2026-12-31T23:30:00Z");
    expect(osloDateStamp(now)).toBe("20270101");
    const id = newAdrId(now, () => 0);
    expect(id).toBe("20270101-0000");
    expect(isNewAdrId(newAdrId(now))).toBe(true);
  });

  it("gir ulike ID-er ved parallell opprettelse samme dag", () => {
    const now = new Date("2026-12-11T10:00:00Z");
    const ids = new Set(Array.from({ length: 500 }, () => newAdrId(now)));
    expect(ids.size).toBeGreaterThan(495);
  });

  it("avviser umulige datoer og tegn utenfor alfabetet", () => {
    expect(isNewAdrId("20261332-abcd")).toBe(false);
    expect(isNewAdrId("20261211-abci")).toBe(false);
    expect(isNewAdrId("20261211-k7q2")).toBe(true);
  });

  it("slugifiserer norske titler", () => {
    expect(slugify("Unngå nummerkonflikter i beslutningsloggen")).toBe(
      "unnga-nummerkonflikter-i-beslutningsloggen",
    );
    expect(slugify("Ærlig «øl» & smør!")).toBe("aerlig-ol-smor");
    expect(slugify("???")).toBe("beslutning");
  });

  it("tolker både gamle og nye filnavn", () => {
    expect(parseAdrFileName("0193-samme-publiseringsregel-for-alle.md")).toMatchObject({
      kind: "legacy",
      id: "0193",
    });
    expect(parseAdrFileName("20261211-k7q2-konfliktfrie-adr-id.md")).toMatchObject({
      kind: "new",
      id: "20261211-k7q2",
    });
    expect(parseAdrFileName("ny-adr.md")).toBeNull();
  });
});

describe("sjekk av ADR-mappen", () => {
  it("avviser nye fortløpende nummer, dubletter og ugyldige navn", () => {
    const problems = checkAdrFiles([
      "README.md",
      "0193-a.md",
      "0194-b.md",
      "0150-x.md",
      "0150-y.md",
      "0150-z.md",
      "0100-a.md",
      "0100-b.md",
      "20261211-k7q2-a.md",
      "20261211-k7q2-b.md",
      "Ny beslutning.md",
    ]);
    expect(problems).toHaveLength(5);
    expect(problems.join("\n")).toMatch(/0194-b\.md: fortløpende nummer brukes ikke lenger/);
    expect(problems.join("\n")).toMatch(/ADR 0150 brukes av flere filer/);
    expect(problems.join("\n")).toMatch(/ADR 0100 brukes av flere filer/);
    expect(problems.join("\n")).toMatch(/ADR 20261211-k7q2 brukes av flere filer/);
    expect(problems.join("\n")).toMatch(/Ny beslutning\.md: ugyldig navn/);
  });

  it("finner henvisninger til nye ADR-er som ikke finnes", () => {
    const text = "Se ADR 20261211-k7q2 og ADR-20261211-zzzz, samt ADR 0177.";
    expect(findDanglingReferences(text, new Set(["20261211-k7q2"]))).toEqual(["20261211-zzzz"]);
  });
});

describe("createAdr", () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("skriver en mal med ID, dato og status", () => {
    dir = mkdtempSync(join(tmpdir(), "adr-"));
    const { id, path } = createAdr("Konfliktfrie ADR-ID-er", {
      dir,
      now: new Date("2026-12-11T09:00:00Z"),
    });
    expect(id).toMatch(/^20261211-/);
    expect(path.endsWith(`${id}-konfliktfrie-adr-id-er.md`)).toBe(true);
    const content = readFileSync(path, "utf8");
    expect(content).toContain(`# ADR ${id}: Konfliktfrie ADR-ID-er`);
    expect(content).toContain("- Dato: 2026-12-11");
    expect(checkAdrFiles(listAdrFileNames(dir))).toEqual([]);
  });
});

/** Det som kan henvise til ADR-er. Git hopper over node_modules og byggefiler, som tar lang tid å gå gjennom. */
const REFERENCE_PATHS = [
  ...["docs", "apps", "packages", "supabase", "data/pipeline/README.md"],
  ...["AGENTS.md", "CLAUDE.md", "README.md", "TODO.md"],
];
const SKIP = "packages/adr/src/";
const TEXT_FILE = /\.(md|ts|tsx|sql|ya?ml)$/;

function filesToScan(): string[] {
  const args = ["ls-files", "-z", "-co", "--exclude-standard", "--", ...REFERENCE_PATHS];
  const files = execFileSync("git", args, { cwd: REPO_ROOT, encoding: "utf8" }).split("\0");
  return files
    .filter((file) => TEXT_FILE.test(file) && !file.startsWith(SKIP))
    .map((file) => join(REPO_ROOT, file));
}

describe("beslutningsloggen i repoet", () => {
  const fileNames = listAdrFileNames(ADR_DIR);

  it("har bare gyldige, unike ADR-ID-er", () => {
    expect(checkAdrFiles(fileNames)).toEqual([]);
  });

  it("henviser bare til nye ADR-ID-er som finnes", () => {
    const existing = new Set(
      fileNames.flatMap((name) => {
        const adr = parseAdrFileName(name);
        return adr?.kind === "new" ? [adr.id] : [];
      }),
    );
    const files = filesToScan();
    expect(files.length).toBeGreaterThan(500);
    const dangling = files.flatMap((path) => {
      let text: string;
      try {
        text = readFileSync(path, "utf8");
      } catch {
        return [];
      }
      return findDanglingReferences(text, existing).map(
        (id) => `${path.slice(REPO_ROOT.length)}: ADR ${id}`,
      );
    });
    expect(dangling).toEqual([]);
  });
});
