import {
  createSupabaseClarificationPort,
  listAllClarifications,
  type ClarificationPort,
} from "@etisk-mat/agent-api";
import type { Clarification } from "@etisk-mat/domain";
import { createSupabaseAdminClient } from "./admin";

/**
 * Server-only tilgang til avklaringskøen (ADR 0182): spørsmål agentene trenger repo-eiers faglige
 * avgjørelse på, og reglene svarene ble til. Tabellen har RLS uten policyer, så lesing og svar går via
 * service_role, og bare etter admin-sjekk (side-vakt og `assertAdminAction`). `null` uten Supabase.
 */
export function getClarificationPort(): ClarificationPort | null {
  const client = createSupabaseAdminClient();
  return client ? createSupabaseClarificationPort(client) : null;
}

export interface AdminClarifications {
  /** Fant vi avklaringskøen (Supabase konfigurert og tabellen lesbar)? */
  available: boolean;
  /** Spørsmål som venter på svar, eldst først (det som har ventet lengst, øverst). */
  open: Clarification[];
  /** Gjeldende regler, sist avgjort først. */
  decided: Clarification[];
}

const UNAVAILABLE: AdminClarifications = { available: false, open: [], decided: [] };

export async function loadAdminClarifications(): Promise<AdminClarifications> {
  const port = getClarificationPort();
  if (!port) return UNAVAILABLE;
  try {
    const [open, decided] = await Promise.all([
      listAllClarifications(port, ["open"]),
      listAllClarifications(port, ["decided"]),
    ]);
    const byRaised = (a: Clarification, b: Clarification) => a.raisedAt.localeCompare(b.raisedAt);
    return { available: true, open: [...open].sort(byRaised), decided };
  } catch {
    return UNAVAILABLE;
  }
}

/** Antall åpne spørsmål (0 når køen ikke kan leses) – for tallindikatoren i menyen. */
export async function countOpenClarifications(): Promise<number> {
  const port = getClarificationPort();
  if (!port) return 0;
  try {
    return (await listAllClarifications(port, ["open"])).length;
  } catch {
    return 0;
  }
}

/**
 * Alle avgjorte regler, for sperrer som bare en regel med eksplisitt `grants` kan løfte (ADR 0184).
 * Kan de ikke leses, gis ingen lov (lukket): da returneres en tom liste.
 */
export async function loadDecidedClarificationRules(): Promise<Clarification[]> {
  const port = getClarificationPort();
  if (!port) return [];
  try {
    return await listAllClarifications(port, ["decided"]);
  } catch {
    return [];
  }
}
