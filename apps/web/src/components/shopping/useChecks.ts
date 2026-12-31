"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

interface Checkable {
  id: string;
  checked: boolean;
}

/** Sant når noe er krysset av siden siden ble hentet. «Tilbake» i nettleseren viser den gamle siden, uten kryssene. */
let outdated = false;

/**
 * Avkryssing som virker med en gang og lagres i bakgrunnen. Siden hentes ikke på nytt, så lista ikke flytter seg mens
 * man går i butikken. Kommer det nye tall fra serveren, gjelder de.
 */
export function useChecks<Item extends Checkable>(
  items: readonly Item[],
  save: (item: Item, checked: boolean) => Promise<{ error?: string }>,
) {
  const [changed, setChanged] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const fromServer = useMemo(
    () => items.map(({ id, checked }) => `${id}:${checked ? 1 : 0}`).join("|"),
    [items],
  );
  useEffect(() => setChanged(new Map()), [fromServer]);

  const router = useRouter();
  useEffect(() => {
    if (!outdated) return;
    outdated = false;
    router.refresh();
  }, [router]);

  const isChecked = ({ id, checked }: Checkable) => changed.get(id) ?? checked;
  const set = (id: string, checked: boolean) =>
    setChanged((previous) => new Map(previous).set(id, checked));

  function toggle(item: Item) {
    const next = !isChecked(item);
    setError(null);
    set(item.id, next);
    outdated = true;
    startTransition(async () => {
      const result = await save(item, next).catch(() => ({
        error: "Fikk ikke kontakt. Sjekk nettet og prøv igjen.",
      }));
      if (result.error) {
        set(item.id, !next);
        setError(result.error);
      }
    });
  }

  return { isChecked, toggle, error, checkedCount: items.filter(isChecked).length };
}
