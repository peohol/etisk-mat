import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  EntityImageCandidate,
  NewEntityImageCandidate,
  type EntityImageCandidateStatus,
} from "@etisk-mat/domain";
import { createSupabaseAdminClient } from "./admin";
import { ENTITY_IMAGE_BUCKET } from "./entity-image";

/**
 * Bildeforslagene fra ChatGPT (#812): radene i `entity_image_candidates` og filene i den private bucketen
 * `image-candidates`. Tabellen har RLS uten policyer, så alt går via service_role, etter at nøkkelen
 * (agent-API-et) eller admin (sidene) er kontrollert. Reglene håndheves i databasefunksjonene.
 */
const CANDIDATE_BUCKET = "image-candidates";
/** Lenkene til de private bildene varer så lenge en gjennomgang normalt tar. */
const PREVIEW_SECONDS = 60 * 60;

type Rejected<C extends string> = { ok: false; code: C };

export interface ImageCandidateStore {
  list(status: EntityImageCandidateStatus, limit: number): Promise<EntityImageCandidate[]>;
  countPending(): Promise<number>;
  /** Lagrer fila og raden. Venter det samme bildet alt, beholdes det, og `created` er false. */
  submit(
    candidate: NewEntityImageCandidate,
    file: Buffer,
    keyId: string,
  ): Promise<{ ok: true; id: string; created: boolean } | Rejected<"too_many_pending">>;
  /** Tar forslaget i bruk. `expectedPath` er bildet redaktøren så på siden (null = ikke noe bilde). */
  approve(input: {
    candidate: EntityImageCandidate;
    altText: string;
    expectedPath: string | null;
    decidedBy: string;
  }): Promise<{ ok: true } | Rejected<"not_pending" | "image_changed">>;
  reject(input: {
    id: string;
    note: string | null;
    decidedBy: string;
  }): Promise<{ ok: true } | Rejected<"not_pending">>;
  /** Kortlivede lenker til de private bildene, nøklet på sti. */
  previewUrls(paths: string[]): Promise<Map<string, string>>;
}

export function getImageCandidateStore(): ImageCandidateStore | null {
  const client = createSupabaseAdminClient();
  return client ? createImageCandidateStore(client) : null;
}

/** Antall forslag som venter (0 når de ikke kan leses), for tallindikatoren i menyen. */
export async function countPendingImageCandidates(): Promise<number> {
  try {
    return (await getImageCandidateStore()?.countPending()) ?? 0;
  } catch {
    return 0;
  }
}

export function createImageCandidateStore(client: SupabaseClient): ImageCandidateStore {
  const candidateFiles = client.storage.from(CANDIDATE_BUCKET);
  const publicFiles = client.storage.from(ENTITY_IMAGE_BUCKET);

  async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await client.rpc(name, args);
    if (error) throw new Error(`${name} feilet: ${error.message}`);
    return data as T;
  }
  /**
   * Kalles bare når databasen har svart at ingen rad peker på filene. Uteblir svaret, vet vi det ikke, og da
   * er en fil for mye bedre enn en rad uten fil.
   */
  const cleanUp = async (files: typeof candidateFiles, paths: string[]) => {
    if (paths.length > 0) await files.remove(paths).catch(() => undefined);
  };

  return {
    async list(status, limit) {
      const { data, error } = await client
        .from("entity_image_candidates")
        .select("*")
        .eq("status", status)
        .order(status === "pending" ? "submitted_at" : "decided_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error(`Lesing av bildeforslag feilet: ${error.message}`);
      return (data ?? []).map(fromRow);
    },

    async countPending() {
      const { count, error } = await client
        .from("entity_image_candidates")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending");
      if (error) throw new Error(`Telling av bildeforslag feilet: ${error.message}`);
      return count ?? 0;
    },

    async submit(candidate, file, keyId) {
      const row = NewEntityImageCandidate.parse(candidate);
      const upload = await candidateFiles.upload(row.storagePath, file, {
        contentType: "image/webp",
        upsert: false,
      });
      if (upload.error) throw new Error(`Lagring av bildefila feilet: ${upload.error.message}`);
      const outcome = await rpc<
        { ok: true; id: string; created: boolean } | Rejected<"too_many_pending">
      >("submit_image_candidate", { candidate: row, p_submitted_by: keyId });
      if (!outcome.ok || !outcome.created) await cleanUp(candidateFiles, [row.storagePath]);
      return outcome;
    },

    async approve({ candidate, altText, expectedPath, decidedBy }) {
      const publicPath = `${candidate.entityType}/${candidate.entityId}/${randomUUID()}.webp`;
      const copy = await candidateFiles.copy(candidate.storagePath, publicPath, {
        destinationBucket: ENTITY_IMAGE_BUCKET,
      });
      if (copy.error) {
        // Er forslaget nettopp avgjort et annet sted, er fila borte. Da er det svaret, ikke en feil.
        const { data } = await client
          .from("entity_image_candidates")
          .select("status")
          .eq("id", candidate.id)
          .maybeSingle();
        if (data && data.status !== "pending") return { ok: false, code: "not_pending" };
        throw new Error(`Kopiering av bildefila feilet: ${copy.error.message}`);
      }
      const outcome = await rpc<
        | { ok: true; candidatePaths: string[]; replacedPath: string | null }
        | Rejected<"not_pending" | "image_changed">
      >("approve_image_candidate", {
        p_id: candidate.id,
        p_public_path: publicPath,
        p_alt_text: altText,
        p_expected_path: expectedPath,
        p_decided_by: decidedBy,
      });
      if (!outcome.ok) {
        await cleanUp(publicFiles, [publicPath]);
        return outcome;
      }
      await cleanUp(candidateFiles, outcome.candidatePaths);
      if (outcome.replacedPath) await cleanUp(publicFiles, [outcome.replacedPath]);
      return { ok: true };
    },

    async reject({ id, note, decidedBy }) {
      const outcome = await rpc<{ ok: true; candidatePath: string } | Rejected<"not_pending">>(
        "reject_image_candidate",
        { p_id: id, p_note: note, p_decided_by: decidedBy },
      );
      if (outcome.ok) await cleanUp(candidateFiles, [outcome.candidatePath]);
      return outcome.ok ? { ok: true } : outcome;
    },

    async previewUrls(paths) {
      if (paths.length === 0) return new Map();
      const { data, error } = await candidateFiles.createSignedUrls(paths, PREVIEW_SECONDS);
      if (error) throw new Error(`Lenker til bildeforslagene feilet: ${error.message}`);
      return new Map(
        data.flatMap(({ path, signedUrl }) => (path && signedUrl ? [[path, signedUrl]] : [])),
      );
    },
  };
}

function fromRow(row: Record<string, unknown>): EntityImageCandidate {
  return EntityImageCandidate.parse({
    id: row.id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    storagePath: row.storage_path,
    altText: row.alt_text,
    width: row.width,
    height: row.height,
    sourceSha256: row.source_sha256,
    promptVersion: row.prompt_version,
    status: row.status,
    submittedAt: row.submitted_at,
    decidedAt: row.decided_at,
    decisionNote: row.decision_note,
  });
}
