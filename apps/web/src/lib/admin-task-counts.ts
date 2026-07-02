import type { AdminTaskCountsView } from "@/components/app-nav";

/*
 * Klient-henting av admin-oppgavetallene (ADR 0152), delt mellom hovedmenyens «Admin»-nedtrekk og
 * admin-menyen – med kortlevd cache + samtidighetsvern, så en navigasjon ikke utløser to identiske
 * kall (begge komponentene henter ved sidebytte). Tallene er pynt: alle feil gir `null`, aldri kast.
 */

const TTL_MS = 15_000;

let cached: { at: number; counts: AdminTaskCountsView } | null = null;
let inflight: Promise<AdminTaskCountsView | null> | null = null;

export async function fetchAdminTaskCounts(): Promise<AdminTaskCountsView | null> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.counts;
  if (inflight) return inflight;
  inflight = fetch("/api/admin/oppgaver")
    .then((res) => (res.ok ? res.json() : null))
    .then((json: { counts?: AdminTaskCountsView } | null) => {
      if (json?.counts) {
        cached = { at: Date.now(), counts: json.counts };
        return json.counts;
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}
