/** Sletter den kortlivede testadmin-en etter kjøringen (no-op i de andre modusene). */
import { test as teardown } from "@playwright/test";
import { adminSessionMode } from "./miljo";
import { deleteEphemeralAdmin } from "./testadmin";

teardown("slett kortlivet testadmin", async () => {
  const mode = adminSessionMode();
  if (mode.kind !== "ephemeral") return;
  await deleteEphemeralAdmin(mode.url, mode.serviceRoleKey, mode.email);
});
