"use client";

import { savePreferences } from "@/app/konto/preferences-actions";
import { deviceStorage } from "./local";
import type { PersistedPreferences, ServerPreferences } from "./types";

/* Valgene til en innlogget bruker lagres på kontoen, og det tar litt tid. Går leseren videre imens,
   kan neste side være laget før lagringen var ferdig, eller lagringen kan bli avbrutt. Derfor skrives
   hvert valg først på enheten (straks), og blir liggende til en side fra tjeneren viser at det er
   lagret. Neste side legger det oppå det tjeneren sendte, og lagrer det på nytt hvis det trengs. */

type Patch = Partial<PersistedPreferences>;
type Account = Pick<ServerPreferences, "userId" | "savedAt">;

interface PendingChoices {
  /** Ny for hvert valg, så svaret på en eldre lagring ikke regnes som svar på et nyere valg. */
  id: string;
  patch: Patch;
  /** Da valget ble gjort (enhetens klokke). */
  chosenAt: number;
  /** Siste lagring på kontoen som var kjent da valget ble gjort (tjenerens klokke). */
  basedOn: string;
  /** Da valget ble lagret på kontoen (tjenerens klokke). Mangler til tjeneren har bekreftet det. */
  savedAt?: string;
}

/** Så lenge vinner et ubekreftet valg over kontoen, også når kontoen er endret imens. */
const UNCONFIRMED_WINS_MS = 10 * 60 * 1000;

export const pendingChoicesKey = (userId: string) => `etiskmat.pending-choices.v1.${userId}`;

function read(userId: string): PendingChoices | null {
  try {
    const raw = deviceStorage.get(pendingChoicesKey(userId));
    return raw ? (JSON.parse(raw) as PendingChoices) : null;
  } catch {
    return null;
  }
}

function write(userId: string, pending: PendingChoices): void {
  deviceStorage.set(pendingChoicesKey(userId), JSON.stringify(pending));
}

const isBefore = (a: string, b: string) => Date.parse(a) < Date.parse(b);

/** Skriver et valg på enheten med en gang. Må følges av `saveChoices`. */
export function recordChoice(account: Account, patch: Patch, now = Date.now()): void {
  const previous = read(account.userId);
  write(account.userId, {
    id: `${now}-${Math.random().toString(36).slice(2)}`,
    patch: { ...previous?.patch, ...patch },
    chosenAt: now,
    basedOn: previous?.savedAt ?? previous?.basedOn ?? account.savedAt,
  });
}

/**
 * Valgene siden fra tjeneren ennå ikke kjenner til, eller null. `account` er det tjeneren sendte.
 * Rydder bort valg som er kommet på plass.
 */
export function choicesMissingFrom(account: Account, now = Date.now()): Patch | null {
  const pending = read(account.userId);
  if (!pending) return null;
  const settled = pending.savedAt
    ? !isBefore(account.savedAt, pending.savedAt)
    : // Ubekreftet: et gammelt valg skal ikke skrive over noe som er lagret senere, f.eks. fra mobilen.
      now - pending.chosenAt > UNCONFIRMED_WINS_MS && isBefore(pending.basedOn, account.savedAt);
  if (!settled) return pending.patch;
  forgetChoices(account.userId);
  return null;
}

export function forgetChoices(userId: string): void {
  cancelScheduledSave();
  deviceStorage.remove(pendingChoicesKey(userId));
}

// Felles for hele fanen (ikke per side): et valg på neste side skal erstatte en ventende lagring.
let scheduled: { userId: string; timer: ReturnType<typeof setTimeout> } | null = null;

function cancelScheduledSave(): void {
  if (scheduled) clearTimeout(scheduled.timer);
  scheduled = null;
}

/** Lagrer valgene på kontoen, straks eller etter `delayMs` (samler f.eks. tastetrykk). */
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
  const sent = read(userId);
  if (!sent) return;
  // Feiler lagringen (nettet er borte, tjenesten er nede), ligger valget på enheten og prøves igjen
  // ved neste valg eller neste side.
  const result = await savePreferences(sent.patch).catch(() => null);
  if (!result?.ok || !result.savedAt) return;
  const current = read(userId);
  if (!current) return;
  write(
    userId,
    current.id === sent.id
      ? { ...current, savedAt: result.savedAt }
      : { ...current, basedOn: result.savedAt },
  );
}
