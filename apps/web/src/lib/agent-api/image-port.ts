import "server-only";
import { randomUUID } from "node:crypto";
import {
  normalizeSearchText,
  type ImagePort,
  type ImageSubject,
  type ImageSubmissionOutcome,
} from "@etisk-mat/agent-api";
import type { EntityImageCandidate } from "@etisk-mat/domain";
import { imageGenerationPrompt, PROMPT_VERSIONS } from "@etisk-mat/prompts";
import { canonicalIngredientId } from "@/data/ingredient-id-bridge";
import type { ImageSubjectEntry } from "@/data/image-subjects";
import { entityImageKey } from "@/lib/supabase/entity-image";
import type { ImageCandidateStore } from "@/lib/supabase/image-candidate";
import { rejectImage, type ReceiveImage } from "./chatgpt-image-transfer";
import { toEntityImageFile } from "./image-processing";

/** Id-en inngår i lagringsstien, så den må holde seg til tegnene oppskrifts- og ingrediens-id-er bruker. */
const SAFE_ID = /^[A-Za-z0-9._-]+$/;
/** Så mange avslag leses for å finne begrunnelsene til et motiv. */
const REJECTIONS_READ = 200;

export interface ImagePortDependencies {
  loadSubjects(): Promise<ImageSubjectEntry[]>;
  /** Nøklene «type:id» for det som alt har bilde. Skal kaste når de ikke kan leses. */
  loadImageKeys(): Promise<ReadonlySet<string>>;
  candidates: ImageCandidateStore;
  receive: ReceiveImage;
}

function findSubject(
  subjects: readonly ImageSubjectEntry[],
  id: string,
): ImageSubjectEntry | undefined {
  const canonical = canonicalIngredientId(id);
  return subjects.find(
    (subject) => subject.id === (subject.type === "ingredient" ? canonical : id),
  );
}

/**
 * Bildeverktøyene for ChatGPT (#812). Et innsendt bilde lagres privat som forslag; ingenting her kan gjøre et
 * bilde synlig.
 */
export function createImagePort(deps: ImagePortDependencies): ImagePort {
  const pending = () => deps.candidates.list("pending", 500);

  return {
    async subjects({ type, query, limit }) {
      const [subjects, withImage, waiting] = await Promise.all([
        deps.loadSubjects(),
        deps.loadImageKeys(),
        pending(),
      ]);
      const waitingByKey = new Map<string, number>();
      for (const { entityType, entityId } of waiting) {
        const key = entityImageKey(entityType, entityId);
        waitingByKey.set(key, (waitingByKey.get(key) ?? 0) + 1);
      }
      const wanted = query ? normalizeSearchText(query) : null;
      const matches = subjects
        .filter((subject) => !type || subject.type === type)
        .map((subject) => {
          const key = entityImageKey(subject.type, subject.id);
          return {
            subject,
            hasImage: withImage.has(key),
            pendingCandidates: waitingByKey.get(key) ?? 0,
          };
        })
        .filter((entry) =>
          wanted
            ? normalizeSearchText(entry.subject.name).includes(wanted)
            : !entry.hasImage && entry.pendingCandidates === 0,
        )
        .sort(
          (a, b) =>
            b.subject.type.localeCompare(a.subject.type) ||
            b.subject.usage - a.subject.usage ||
            a.subject.name.localeCompare(b.subject.name, "nb"),
        );
      return {
        total: matches.length,
        items: matches
          .slice(0, limit)
          .map(({ subject, hasImage, pendingCandidates }): ImageSubject => ({
            id: subject.id,
            type: subject.type,
            name: subject.name,
            hasImage,
            pendingCandidates,
          })),
      };
    },

    async briefs(ids) {
      const [subjects, rejected] = await Promise.all([
        deps.loadSubjects(),
        deps.candidates.list("rejected", REJECTIONS_READ),
      ]);
      return ids.flatMap((id) => {
        const subject = findSubject(subjects, id);
        return subject
          ? [
              {
                id,
                type: subject.type,
                name: subject.name,
                prompt: imageGenerationPrompt({
                  entityType: subject.type,
                  name: subject.name,
                  ...(subject.context ? { description: subject.context } : {}),
                }),
                previousRejections: rejectionNotes(rejected, subject),
              },
            ]
          : [];
      });
    },

    async submit(caller, submission): Promise<ImageSubmissionOutcome> {
      const subject = findSubject(await deps.loadSubjects(), submission.entityId);
      if (!subject || !SAFE_ID.test(subject.id)) return rejectImage("unknown_id");
      if (
        !submission.replaceExisting &&
        (await deps.loadImageKeys()).has(entityImageKey(subject.type, subject.id))
      ) {
        return rejectImage("image_exists");
      }

      const received = await deps.receive(submission.downloadUrl);
      if (!received.ok) return received;
      const { image, host } = received;
      const facts = { host, sizeBytes: image.bytes.byteLength, sha256: image.sha256 };
      if (submission.expectedSha256 && submission.expectedSha256 !== image.sha256) {
        return rejectImage("checksum_mismatch", facts);
      }
      const file = await toEntityImageFile(image);
      if (!file) {
        return rejectImage("image_too_small", {
          ...facts,
          width: image.width,
          height: image.height,
        });
      }

      const stored = await deps.candidates.submit(
        {
          entityType: subject.type,
          entityId: subject.id,
          storagePath: `${subject.type}/${subject.id}/${randomUUID()}.webp`,
          altText: submission.altText,
          width: file.width,
          height: file.height,
          sourceSha256: image.sha256,
          promptVersion: PROMPT_VERSIONS.imageGeneration,
        },
        file.bytes,
        caller.keyId,
      );
      if (!stored.ok) return rejectImage(stored.code, facts);
      return {
        ok: true,
        value: {
          candidateId: stored.id,
          alreadyReceived: !stored.created,
          subject: { id: subject.id, type: subject.type, name: subject.name },
          width: file.width,
          height: file.height,
          received: {
            mimeType: image.mimeType,
            sizeBytes: image.bytes.byteLength,
            sha256: image.sha256,
            host,
          },
        },
      };
    },

    async candidates({ status, limit }) {
      const [candidates, subjects] = await Promise.all([
        deps.candidates.list(status, limit),
        deps.loadSubjects(),
      ]);
      const names = new Map(
        subjects.map((entry) => [entityImageKey(entry.type, entry.id), entry.name]),
      );
      return candidates.map((candidate) => ({
        ...candidate,
        name:
          names.get(entityImageKey(candidate.entityType, candidate.entityId)) ?? candidate.entityId,
      }));
    },
  };
}

function rejectionNotes(rejected: EntityImageCandidate[], subject: ImageSubjectEntry): string[] {
  return rejected.flatMap((candidate) =>
    candidate.entityType === subject.type &&
    candidate.entityId === subject.id &&
    candidate.decisionNote
      ? [candidate.decisionNote]
      : [],
  );
}
