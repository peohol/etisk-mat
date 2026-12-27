import { createHash, randomBytes, randomInt } from "node:crypto";

/**
 * Regler for innlogging med QR-kode. PC-en får to hemmeligheter: én i QR-koden, som mobilen godkjenner med, og én i
 * en informasjonskapsel, som bare den PC-en kan hente innloggingen med. Et bilde av skjermen er derfor ikke nok.
 */
export const QR_LOGIN_SECONDS = 180;

const CHOICES = 3;

export interface NewQrLogin {
  approveSecret: string;
  pollSecret: string;
  /** Tallet PC-en viser. Mobilen må velge det blant `choices`, så man ikke godkjenner en annen skjerm. */
  confirmNumber: number;
  choices: number[];
}

export function createQrLogin(): NewQrLogin {
  const choices = new Set<number>();
  while (choices.size < CHOICES) choices.add(randomInt(10, 100));
  const list = [...choices];
  return {
    approveSecret: randomBytes(32).toString("base64url"),
    pollSecret: randomBytes(32).toString("base64url"),
    confirmNumber: list[randomInt(CHOICES)]!,
    choices: list,
  };
}

export function hashQrSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

const BROWSERS: [RegExp, string][] = [
  [/Edg/, "Edge"],
  [/OPR\//, "Opera"],
  [/SamsungBrowser/, "Samsung Internett"],
  [/Firefox|FxiOS/, "Firefox"],
  [/Chrome|CriOS/, "Chrome"],
  [/Safari/, "Safari"],
];
const SYSTEMS: [RegExp, string][] = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/CrOS/, "Chromebook"],
  [/Windows/, "Windows"],
  [/Macintosh/, "Mac"],
  [/Linux/, "Linux"],
];

/** «Chrome på Windows». Bare til gjenkjenning; nettleseren kan oppgi hva den vil. */
export function describeDevice(userAgent: string | null): string {
  const match = (list: [RegExp, string][]) =>
    list.find(([pattern]) => pattern.test(userAgent ?? ""))?.[1];
  const browser = match(BROWSERS);
  const system = match(SYSTEMS);
  if (browser && system) return `${browser} på ${system}`;
  return browser ?? system ?? "Ukjent enhet";
}
