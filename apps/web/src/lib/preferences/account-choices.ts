"use client";

import type { DeviceChange, PreferenceChange } from "@etisk-mat/domain";
import { savePreferences } from "@/app/konto/preferences-actions";
import { applyChange, outstandingChange } from "./changes";
import { deviceId, deviceStorage } from "./local";
import type { PersistedPreferences, ServerPreferences } from "./types";

/* Valgene til en innlogget bruker lagres på kontoen, og det tar litt tid. Går leseren videre imens,
   kan neste side være laget før lagringen var ferdig, eller lagringen kan bli avbrutt. Derfor skrives
   hvert valg først på enheten (straks), og blir liggende til en side fra tjeneren viser at det er
   lagret. Neste side legger det oppå det tjeneren sendte, og lagrer det på nytt hvis det trengs. */

type Account = Pick<ServerPreferences, "userId" | "savedAt" | "ingredientChanges">;

/** Et valg på vei til kontoen. */
interface PendingChange extends DeviceChange {
  /** Da valget ble lagret på kontoen (tjenerens klokke). Mangler til tjeneren har bekreftet det. */
  savedAt?: string;
}

export const pendingChoicesKey = (userId: string) => `etiskmat.pending-choices.v1.${userId}`;

function read(userId: string): PendingChange[] {
  try {
    const raw = deviceStorage.get(pendingChoicesKey(userId));
    const pending: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(pending) ? (pending as PendingChange[]) : [];
  } catch {
    return [];
  }
}

function write(userId: string, pending: PendingChange[]): void {
  if (pending.length > 0) {
    deviceStorage.set(pendingChoicesKey(userId), JSON.stringify(pending));
  } else {
    deviceStorage.remove(pendingChoicesKey(userId));
  }
}

/** Skriver valg på enheten med en gang. Må følges av `saveChoices`. */
export function recordChoice(account: Account, change: PreferenceChange): void {
  const pending = read(account.userId);
  // Et nyere valg erstatter et eldre av samme slag, så lista ikke vokser mens leseren prøver seg frem.
  const earlier = pending
    .map((entry) => ({
      ...entry,
      change: Object.fromEntries(Object.entries(entry.change).filter(([key]) => !(key in change))),
    }))
    .filter((entry) => Object.keys(entry.change).length > 0);
  const lastSeq = Math.max(0, ...pending.map((entry) => entry.seq));
  write(account.userId, [
    ...earlier,
    { seq: Math.max(Date.now(), lastSeq + 1), basedOn: account.savedAt, change },
  ]);
}

/**
 * `prefs` med valgene siden fra tjeneren ennå ikke kjenner til, eller null hvis den har alt.
 * `account` er det tjeneren sendte. Rydder bort valg som er kommet på plass.
 */
export function withMissingChoices(
  account: Account,
  prefs: PersistedPreferences,
): PersistedPreferences | null {
  const pending = read(account.userId);
  const missing = pending.filter(
    (entry) => !entry.savedAt || Date.parse(account.savedAt) < Date.parse(entry.savedAt),
  );
  if (missing.length < pending.length) write(account.userId, missing);
  if (missing.length === 0) return null;
  const device = deviceId();
  return missing.reduce(
    (next, entry) => applyChange(next, outstandingChange(account.ingredientChanges, device, entry)),
    prefs,
  );
}

export function forgetChoices(userId: string): void {
  cancelScheduledSave();
  write(userId, []);
}

// Felles for hele fanen (ikke per side): et valg på neste side skal erstatte en ventende lagring.
let scheduled: { userId: string; timer: ReturnType<typeof setTimeout> } | null = null;

function cancelScheduledSave(): void {
  if (scheduled) clearTimeout(scheduled.timer);
  scheduled = null;
}

/** Sender valgene kontoen ikke har, straks eller etter `delayMs` (samler f.eks. tastetrykk). */
export function saveChoices(userId: string, delayMs = 0): void {
  cancelScheduledSave();
  if (delayMs > 0) {
    scheduled = { userId, timer: setTimeout(() => saveChoices(userId), delayMs) };
    return;
  }
  void sendChoices(userId);
}

/** Lagrer straks det som ellers ville ventet. */
export function flushChoices(): void {
  if (scheduled) saveChoices(scheduled.userId);
}

async function sendChoices(userId: string): Promise<void> {
  const changes = read(userId)
    .filter((entry) => !entry.savedAt)
    .map(({ seq, basedOn, change }) => ({ seq, basedOn, change }));
  if (changes.length === 0) return;
  // Feiler lagringen (nettet er borte, tjenesten er nede), ligger valget på enheten og prøves igjen
  // ved neste valg eller neste side.
  const result = await savePreferences({ device: deviceId(), changes }).catch(() => null);
  const savedAt = result?.ok ? result.savedAt : undefined;
  if (!savedAt) return;
  const sent = new Set(changes.map((entry) => entry.seq));
  write(
    userId,
    read(userId).map((entry) => (sent.has(entry.seq) ? { ...entry, savedAt } : entry)),
  );
}
