"use client";

import { useEffect } from "react";

/**
 * Ruller siden til seksjonen der siste handling skjedde (ADR 0160). Next.js dropper #anker-delen
 * ved server-action-redirect, så uten denne ville admin lande øverst på siden mens tilbakemeldingen
 * (banneret) sto langt nede i problem-/kjøring-seksjonen. `nonce` (satt per forespørsel av den
 * dynamiske siden) sørger for at rullingen skjer ved HVER redirect, også når status er den samme.
 */
export function ScrollToSection({ targetId, nonce }: { targetId: string; nonce: number }) {
  useEffect(() => {
    document.getElementById(targetId)?.scrollIntoView({ behavior: "auto", block: "start" });
  }, [targetId, nonce]);
  return null;
}
