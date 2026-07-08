"use client";

import { useFormStatus } from "react-dom";
import { useActionLoading } from "@/components/NavigationLoader";

/**
 * Viser den samme lasteindikatoren som ved sidebytte mens et `<form action={…}>` sin server-handling
 * pågår – umiddelbar tilbakemelding på at knappeklikket er registrert og at systemet jobber (lagring,
 * sending til databasen, igangsetting av en jobb). Plasseres som barn INNE i skjemaet (aldri i samme
 * komponent som selve `<form>`, siden `useFormStatus` leser status fra nærmeste over-liggende skjema).
 * Rendrer ingenting selv.
 *
 * `slowActionMs` overstyrer nødbremsen for skjemaer hvis handling lovlig kan ta lengre tid enn
 * standardgrensen (30 s) – f.eks. en rute med høy `maxDuration`. Uten den slukner indikatoren når
 * nødbremsen løper ut, selv om handlingen fortsatt pågår.
 */
export function FormBusyIndicator({ slowActionMs }: { slowActionMs?: number } = {}) {
  const { pending } = useFormStatus();
  useActionLoading(pending, slowActionMs);
  return null;
}
