/**
 * Laster ned alle Storage-filer (bilder) fra Supabase til en mappe, som del av den nattlige
 * sikkerhetskopien (.github/workflows/backup-supabase-dev.yml). KUN LESING.
 *
 * Bruk (secrets leses fra miljøet og logges aldri):
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… pnpm backup:storage <målmappe>
 */
import { writeFile } from "node:fs/promises";
import { createSupabaseServerClient } from "../supabase/client";
import {
  backupStorageObjects,
  manifestPath,
  manifestToTsv,
  type StorageReader,
} from "../backup/storageObjects";

async function main(): Promise<void> {
  const root = process.argv[2];
  if (!root) throw new Error("Oppgi målmappe: pnpm backup:storage <målmappe>");

  const storage = createSupabaseServerClient().storage;
  const reader: StorageReader = {
    listBuckets: () => storage.listBuckets(),
    list: (bucket, prefix, options) => storage.from(bucket).list(prefix, options),
    download: (bucket, path) => storage.from(bucket).download(path),
  };

  const manifest = await backupStorageObjects(reader, root);
  await writeFile(manifestPath(root), manifestToTsv(manifest));
  const bytes = manifest.reduce((sum, o) => sum + o.bytes, 0);
  console.log(`Lastet ned ${manifest.length} filer (${bytes} bytes) til ${root}.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
