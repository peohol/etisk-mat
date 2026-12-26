/**
 * Sikkerhetskopi av filer i Supabase Storage (bilder o.l.). Databasekopien (`supabase db dump`)
 * inneholder bare metadata om filene, ikke selve innholdet; Supabase sine egne daglige kopier tar
 * heller ikke med filene. Denne modulen laster derfor ned hver fil til en lokal mappe og lager en
 * manifest-liste som backup-workflowen kontrollerer mot `storage.objects` i den gjenopprettede kopien.
 *
 * KUN LESING mot Supabase. Ren logikk med injisert klient, så den kan testes uten nettverk.
 */
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";

/** Det lille utsnittet av supabase-js `storage` vi trenger (gjør modulen testbar). */
export interface StorageReader {
  listBuckets(): Promise<{ data: { name: string }[] | null; error: { message: string } | null }>;
  list(
    bucket: string,
    prefix: string,
    options: { limit: number; offset: number },
  ): Promise<{
    data: { name: string; id: string | null; metadata: Record<string, unknown> | null }[] | null;
    error: { message: string } | null;
  }>;
  download(
    bucket: string,
    path: string,
  ): Promise<{ data: Blob | null; error: { message: string } | null }>;
}

export interface BackedUpObject {
  bucket: string;
  path: string;
  bytes: number;
  sha256: string;
}

const PAGE_SIZE = 1000;

// Feilmeldingene havner i en logg andre kan lese, og viser derfor bare bøtta, ikke filstien.
function fail(action: string, error: { message: string }): never {
  throw new Error(`Storage: klarte ikke å ${action}: ${error.message}`);
}

/** Lister alle filstier i en bøtte, rekursivt gjennom mapper og med paginering. */
export async function listAllObjectPaths(
  reader: StorageReader,
  bucket: string,
  prefix = "",
): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await reader.list(bucket, prefix, { limit: PAGE_SIZE, offset });
    if (error) fail(`liste filer i ${bucket}`, error);
    const entries = data ?? [];
    for (const entry of entries) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      // Mapper har verken id eller metadata i Storage-API-et; filer har begge.
      if (entry.id === null && entry.metadata === null) {
        paths.push(...(await listAllObjectPaths(reader, bucket, path)));
      } else {
        paths.push(path);
      }
    }
    if (entries.length < PAGE_SIZE) return paths;
  }
}

/** Hindrer at en filsti fra Storage skriver utenfor målmappen (f.eks. «../»). */
export function safeLocalPath(root: string, bucket: string, path: string): string {
  const base = resolve(root);
  const target = resolve(base, bucket, path);
  if (!target.startsWith(base + sep)) {
    throw new Error(`Storage: ugyldig filsti i ${bucket}`);
  }
  return target;
}

/** Laster ned alle filer i alle bøtter til `root/<bøtte>/<sti>` og returnerer manifestet. */
export async function backupStorageObjects(
  reader: StorageReader,
  root: string,
): Promise<BackedUpObject[]> {
  const { data: buckets, error } = await reader.listBuckets();
  if (error) fail("liste bøtter", error);

  // Mappen lages alltid, så manifestet kan skrives også når Storage er tom.
  await mkdir(root, { recursive: true });
  const manifest: BackedUpObject[] = [];
  for (const { name: bucket } of buckets ?? []) {
    for (const path of await listAllObjectPaths(reader, bucket)) {
      const download = await reader.download(bucket, path);
      if (download.error || !download.data) {
        fail(`laste ned en fil fra ${bucket}`, download.error ?? { message: "tomt svar" });
      }
      const bytes = Buffer.from(await download.data.arrayBuffer());
      const target = safeLocalPath(root, bucket, path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes);
      manifest.push({
        bucket,
        path,
        bytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      });
    }
  }
  return manifest.sort((a, b) => (`${a.bucket}/${a.path}` < `${b.bucket}/${b.path}` ? -1 : 1));
}

/** Manifest som TSV: bøtte, sti, bytes, sha256 – lett å sammenligne i shell. */
export function manifestToTsv(manifest: BackedUpObject[]): string {
  return manifest.map((o) => [o.bucket, o.path, o.bytes, o.sha256].join("\t")).join("\n") + "\n";
}

export function manifestPath(root: string): string {
  return join(root, "manifest.tsv");
}
