"use client";

import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true });
  return () => observer.disconnect();
}

/** Et valg fra layoutverkstedet, for de få delene som ikke kan styres med CSS alene (bare i prototypen). */
export const useLayoutVariant = (name: string): string | null =>
  useSyncExternalStore(
    subscribe,
    () => document.documentElement.getAttribute(`data-lx-${name}`),
    () => null,
  );
