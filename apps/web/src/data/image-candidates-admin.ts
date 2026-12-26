import "server-only";
import type { EntityImageType } from "@etisk-mat/domain";
import { loadImageSubjects } from "@/data/image-subjects";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadChatGptConnection } from "@/lib/supabase/agent-oauth";
import {
  entityImageKey,
  entityImagePublicUrl,
  listEntityImages,
} from "@/lib/supabase/entity-image";
import { createImageCandidateStore } from "@/lib/supabase/image-candidate";

/** Et forslag slik bildesiden i admin viser det. */
export interface ImageCandidateCard {
  id: string;
  /** Felles for alle forslag til samme motiv. */
  subjectKey: string;
  type: EntityImageType;
  name: string;
  href: string | null;
  previewUrl: string | null;
  altText: string;
  width: number;
  height: number;
  /** Bildet som er i bruk nå, og som blir byttet ut. */
  current: { storagePath: string; url: string | null } | null;
}

export interface ImageAdminData {
  cards: ImageCandidateCard[];
  /** Motiver uten bilde og uten forslag som venter. */
  missing: Record<EntityImageType, number>;
  connectedAt: string | null;
}

const MAX_CARDS = 100;

/** Alt bildesiden trenger, eller null når databasen ikke er tilgjengelig. */
export async function loadImageAdminData(): Promise<ImageAdminData | null> {
  const client = createSupabaseAdminClient();
  if (!client) return null;
  const store = createImageCandidateStore(client);
  try {
    const [candidates, subjects, images, connection] = await Promise.all([
      store.list("pending", MAX_CARDS),
      loadImageSubjects(),
      listEntityImages(),
      loadChatGptConnection(client),
    ]);
    const previews = await store.previewUrls(candidates.map((candidate) => candidate.storagePath));
    const subjectByKey = new Map(
      subjects.map((subject) => [entityImageKey(subject.type, subject.id), subject]),
    );
    const imageByKey = new Map(
      images.map((image) => [entityImageKey(image.entityType, image.entityId), image]),
    );
    const cards = candidates.map((candidate): ImageCandidateCard => {
      const subjectKey = entityImageKey(candidate.entityType, candidate.entityId);
      const subject = subjectByKey.get(subjectKey);
      const current = imageByKey.get(subjectKey);
      return {
        id: candidate.id,
        subjectKey,
        type: candidate.entityType,
        name: subject?.name ?? candidate.entityId,
        href: subject?.href ?? null,
        previewUrl: previews.get(candidate.storagePath) ?? null,
        altText: candidate.altText,
        width: candidate.width,
        height: candidate.height,
        current: current
          ? { storagePath: current.storagePath, url: entityImagePublicUrl(current.storagePath) }
          : null,
      };
    });
    const waiting = new Set(cards.map((card) => card.subjectKey));
    const missing = { recipe: 0, ingredient: 0 };
    for (const [key, subject] of subjectByKey) {
      if (!imageByKey.has(key) && !waiting.has(key)) missing[subject.type] += 1;
    }
    return { cards, missing, connectedAt: connection?.connectedAt ?? null };
  } catch {
    return null;
  }
}
