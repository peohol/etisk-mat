import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { safeNextPath } from "./safe-next";

/** Felles avslutning for alle innloggingsmåtene: tilbake til siden brukeren prøvde å nå, ellers kontosiden. */
export function finishLogin(next: string | undefined): never {
  revalidatePath("/", "layout");
  redirect(safeNextPath(next));
}
