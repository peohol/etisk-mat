import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";

const PAGE_SIZE = 500;

/** Navnene på tabellen, viewet og RPC-ene for én type versjonerte, uforanderlige rader (ADR 0177). */
export interface VersionedSnapshotNames {
  table: string;
  currentView: string;
  insertRpc: string;
  retractRpc: string;
  /** Kolonnen viewet sorteres på ved sidevis henting. */
  orderBy: string;
}

/** Felles lagringsport for versjonerte rader: legg inn, trekk tilbake, les gjeldende. */
export interface VersionedSnapshotRowStore<Row> {
  /** Legger inn én ny versjon (allerede validert). Returnerer ny id. */
  insertSnapshot(snapshot: unknown): Promise<string>;
  /** Trekker én rad tilbake. `false` når den ikke fantes eller allerede var trukket tilbake. */
  retractSnapshot(id: string, reason: string): Promise<boolean>;
  /** Gjeldende rad per subjekt (nyeste ikke-tilbaketrukne), alle sider hentet. */
  selectCurrent(): Promise<Row[]>;
  /** Om raden er trukket tilbake: `true`/`false`, eller `null` når den ikke finnes. */
  selectRetracted(id: string): Promise<boolean | null>;
}

/**
 * Supabase-adapter for versjonerte rader. Skriving går via RPC-ene (service_role); databasen selv nekter
 * endring og sletting. Lesing går via viewet med gjeldende rad per subjekt.
 */
export function createSupabaseVersionedSnapshotStore<Row>(
  client: SupabaseClient,
  names: VersionedSnapshotNames,
): VersionedSnapshotRowStore<Row> {
  return {
    async insertSnapshot(snapshot: unknown): Promise<string> {
      const { data, error } = await client.rpc(names.insertRpc, { snapshot });
      if (error) throw new RepositoryError(`Supabase ${names.insertRpc} feilet: ${error.message}`);
      return String(data);
    },

    async retractSnapshot(id: string, reason: string): Promise<boolean> {
      const { data, error } = await client.rpc(names.retractRpc, { p_id: id, p_reason: reason });
      if (error) throw new RepositoryError(`Supabase ${names.retractRpc} feilet: ${error.message}`);
      return data === true;
    },

    async selectRetracted(id: string): Promise<boolean | null> {
      const { data, error } = await client
        .from(names.table)
        .select("retracted_at")
        .eq("id", id)
        .maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select (${names.table}) feilet: ${error.message}`);
      }
      if (!data) return null;
      return (data as { retracted_at: string | null }).retracted_at !== null;
    },

    async selectCurrent(): Promise<Row[]> {
      // Få rader per subjekt, hentet side for side så ingenting kuttes av PostgREST-grensen.
      const rows: Row[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await client
          .from(names.currentView)
          .select("*")
          .order(names.orderBy)
          .order("id")
          .range(from, from + PAGE_SIZE - 1);
        if (error) {
          throw new RepositoryError(
            `Supabase select (${names.currentView}) feilet: ${error.message}`,
          );
        }
        const page = (data ?? []) as Row[];
        rows.push(...page);
        if (page.length < PAGE_SIZE) return rows;
      }
    },
  };
}
