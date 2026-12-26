import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROT = resolve(import.meta.dirname, "../..");
const les = (sti) => readFileSync(join(ROT, sti), "utf8");
const arbeidsflyter = readdirSync(join(ROT, ".github/workflows")).map((fil) => ({
  fil,
  tekst: les(`.github/workflows/${fil}`),
}));

// Artefakter kan lastes ned av alle som kan lese repoet. Ingen workflow får derfor laste opp selv.
describe("artefakter fra GitHub Actions", () => {
  it.each(arbeidsflyter)("$fil laster ikke opp noe utenom den krypterte veien", ({ tekst }) => {
    expect(tekst).not.toMatch(
      /uses:\s*["']?actions\/(upload-artifact|upload-pages-artifact|cache)\b/,
    );
  });

  it("den krypterte veien laster bare opp fila krypter.sh laget", () => {
    const action = les(".github/actions/lagre-kryptert/action.yml");
    expect(action.match(/uses:\s*actions\/upload-artifact/g)).toHaveLength(1);
    expect(action).toMatch(/^\s+path: \$\{\{ steps\.krypter\.outputs\.fil \}\}$/m);
    expect(action).toContain('fil="$RUNNER_TEMP/$NAVN.tar.gz.age"');
  });

  it("mottaker.txt har en offentlig nøkkel og ingen hemmelig", () => {
    const linjer = les("scripts/kryptering/mottaker.txt")
      .split("\n")
      .filter((linje) => linje && !linje.startsWith("#"));
    expect(linjer.length).toBeGreaterThan(0);
    for (const linje of linjer) expect(linje).toMatch(/^age1[02-9ac-hj-np-z]{58}$/);
    expect(les("scripts/kryptering/mottaker.txt")).not.toMatch(/AGE-SECRET-KEY/i);
  });
});

const harAge = (() => {
  try {
    execFileSync("age-keygen", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

// Trenger age. Mangler det (CI), dekkes det samme av gjenopprettingstesten i backup-workflowen.
describe.skipIf(!harAge)("krypter.sh og dekrypter.sh", () => {
  const HEMMELIG = "hemmelig-innhold@example.test";
  let mappe;
  const kjor = (skript, ...args) =>
    execFileSync("bash", [join(ROT, "scripts/kryptering", skript), ...args], { stdio: "pipe" });
  const nyNokkel = (navn) => {
    const fil = join(mappe, navn);
    execFileSync("age-keygen", ["-o", fil], { stdio: "ignore" });
    return { fil, offentlig: execFileSync("age-keygen", ["-y", fil], { encoding: "utf8" }).trim() };
  };

  beforeAll(() => {
    mappe = mkdtempSync(join(tmpdir(), "kryptering-"));
    mkdirSync(join(mappe, "kopi/db"), { recursive: true });
    writeFileSync(join(mappe, "kopi/db/data.sql"), `${HEMMELIG}\n`.repeat(5000));
  });
  afterAll(() => rmSync(mappe, { recursive: true, force: true }));

  it("gir samme innhold tilbake, og ingenting kan leses i den krypterte fila", () => {
    const nokkel = nyNokkel("nokkel.txt");
    const ut = join(mappe, "kopi.tar.gz.age");
    kjor("krypter.sh", join(mappe, "kopi"), ut, nokkel.offentlig);
    const kryptert = readFileSync(ut);
    expect(kryptert.subarray(0, 21).toString()).toBe("age-encryption.org/v1");
    expect(kryptert.includes(Buffer.from([0x1f, 0x8b, 0x08, 0x00]))).toBe(false);

    kjor("dekrypter.sh", ut, nokkel.fil, join(mappe, "apnet"));
    expect(readFileSync(join(mappe, "apnet/kopi/db/data.sql"), "utf8")).toBe(
      `${HEMMELIG}\n`.repeat(5000),
    );
    expect(() => kjor("dekrypter.sh", ut, nyNokkel("feil.txt").fil, join(mappe, "feil"))).toThrow();
  });

  it("lagrer ingenting når krypteringen feiler", () => {
    const ut = join(mappe, "feilet.tar.gz.age");
    expect(() => kjor("krypter.sh", join(mappe, "kopi"), ut, "ikke-en-nokkel")).toThrow();
    expect(() => kjor("krypter.sh", join(mappe, "finnes-ikke"), ut)).toThrow();
    expect(existsSync(ut)).toBe(false);
    expect(() => kjor("krypter.sh", join(mappe, "kopi"), join(mappe, "kopi.tar.gz"))).toThrow();
  });
});
