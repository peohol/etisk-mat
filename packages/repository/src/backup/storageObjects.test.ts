import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  backupStorageObjects,
  listAllObjectPaths,
  manifestToTsv,
  safeLocalPath,
  type StorageReader,
} from "./storageObjects";

/** Falsk Storage: filer som "bøtte/sti" → innhold. Mapper utledes av stiene. */
function fakeStorage(files: Record<string, string>, pageSize = 1000): StorageReader {
  const ok = <T>(data: T) => Promise.resolve({ data, error: null });
  return {
    listBuckets: () =>
      ok([...new Set(Object.keys(files).map((k) => k.split("/")[0]!))].map((name) => ({ name }))),
    list: (bucket, prefix, { offset }) => {
      const start = prefix ? `${bucket}/${prefix}/` : `${bucket}/`;
      const children = new Map<string, boolean>();
      for (const key of Object.keys(files)) {
        if (!key.startsWith(start)) continue;
        const [head, ...rest] = key.slice(start.length).split("/");
        children.set(head!, rest.length === 0);
      }
      const entries = [...children].map(([name, isFile]) =>
        isFile ? { name, id: name, metadata: { size: 1 } } : { name, id: null, metadata: null },
      );
      return ok(entries.slice(offset, offset + pageSize));
    },
    download: (bucket, path) => {
      const content = files[`${bucket}/${path}`];
      return content === undefined
        ? Promise.resolve({ data: null, error: { message: "not found" } })
        : ok(new Blob([content]));
    },
  };
}

describe("listAllObjectPaths", () => {
  it("går rekursivt gjennom mapper", async () => {
    const reader = fakeStorage({ "b/a.jpg": "1", "b/x/y/z.png": "2", "b/x/w.jpg": "3" });
    expect((await listAllObjectPaths(reader, "b")).sort()).toEqual([
      "a.jpg",
      "x/w.jpg",
      "x/y/z.png",
    ]);
  });
});

describe("backupStorageObjects", () => {
  it("laster ned alle filer og lager manifest med størrelse og sjekksum", async () => {
    const root = await mkdtemp(join(tmpdir(), "storage-backup-"));
    const reader = fakeStorage({ "bilder/r/1.jpg": "abc", "andre/2.png": "de" });
    const manifest = await backupStorageObjects(reader, root);

    expect(manifest.map((o) => `${o.bucket}/${o.path}:${o.bytes}`)).toEqual([
      "andre/2.png:2",
      "bilder/r/1.jpg:3",
    ]);
    expect(await readFile(join(root, "bilder/r/1.jpg"), "utf8")).toBe("abc");
    expect(manifestToTsv(manifest).split("\n")[0]).toMatch(/^andre\t2\.png\t2\t[0-9a-f]{64}$/);
  });

  it("lager målmappen også når Storage er tom", async () => {
    const root = join(await mkdtemp(join(tmpdir(), "sb-")), "storage");
    expect(await backupStorageObjects(fakeStorage({}), root)).toEqual([]);
    await expect(readFile(join(root, "..", "storage"), "utf8")).rejects.toThrow(/EISDIR/);
  });

  it("feiler høyt hvis en fil ikke kan lastes ned", async () => {
    const reader = fakeStorage({ "b/a.jpg": "1" });
    const broken: StorageReader = {
      ...reader,
      download: () => Promise.resolve({ data: null, error: { message: "nede" } }),
    };
    await expect(
      backupStorageObjects(broken, await mkdtemp(join(tmpdir(), "sb-"))),
    ).rejects.toThrow(/nede/);
  });
});

describe("safeLocalPath", () => {
  it("avviser stier som går ut av målmappen", () => {
    expect(() => safeLocalPath("/tmp/x", "b", "../../etc/passwd")).toThrow(/ugyldig/);
    expect(safeLocalPath("/tmp/x", "b", "a/c.jpg")).toBe("/tmp/x/b/a/c.jpg");
  });
});
