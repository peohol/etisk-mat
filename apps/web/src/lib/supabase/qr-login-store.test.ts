import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { claimQrLogin, decideQrLogin, findOpenQrLogin, openQrLogin } from "./qr-login-store";

type Row = Record<string, unknown>;

/** Bare den lille delen av Supabase-klienten lagringen bruker, over en liste i minnet. */
function memoryClient(rows: Row[]): SupabaseClient {
  const query = () => {
    const filters: ((row: Row) => boolean)[] = [];
    let run = (hits: Row[]): Row[] => hits;
    const execute = () => run(rows.filter((row) => filters.every((filter) => filter(row))));
    const builder = {
      select: () => builder,
      insert(row: Row) {
        run = () => {
          rows.push({ status: "pending", ...row });
          return [];
        };
        return builder;
      },
      update(values: Row) {
        run = (hits) => hits.map((row) => Object.assign(row, values));
        return builder;
      },
      delete() {
        run = (hits) => {
          for (const hit of hits) rows.splice(rows.indexOf(hit), 1);
          return hits;
        };
        return builder;
      },
      eq(key: string, value: unknown) {
        filters.push((row) => row[key] === value);
        return builder;
      },
      gt(key: string, value: string) {
        filters.push((row) => String(row[key]) > value);
        return builder;
      },
      lt(key: string, value: string) {
        filters.push((row) => String(row[key]) < value);
        return builder;
      },
      maybeSingle: async () => ({ data: execute()[0] ?? null, error: null }),
      then(resolve: (result: unknown) => void) {
        const data = execute();
        resolve({ data, count: data.length, error: null });
      },
    };
    return builder;
  };
  return { from: query } as unknown as SupabaseClient;
}

describe("innlogging med QR-kode", () => {
  let rows: Row[];
  let client: SupabaseClient;
  const open = async () => (await openQrLogin(client, "Chrome på Windows"))!;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-27T12:00:00Z") });
    rows = [];
    client = memoryClient(rows);
  });
  afterEach(() => vi.useRealTimers());

  it("gir PC-en innloggingen én gang når mobilen velger riktig tall", async () => {
    const login = await open();
    expect(await claimQrLogin(client, login.pollSecret)).toEqual({ status: "pending" });
    expect(await decideQrLogin(client, login.approveSecret, "bruker-1", login.confirmNumber)).toBe(
      "approved",
    );
    expect(await claimQrLogin(client, login.pollSecret)).toEqual({
      status: "approved",
      userId: "bruker-1",
    });
    expect(await claimQrLogin(client, login.pollSecret)).toEqual({ status: "expired" });
  });

  it("avslår for godt ved feil tall eller nei", async () => {
    for (const answer of ["wrong", null] as const) {
      const login = await open();
      const wrong = login.choices.find((choice) => choice !== login.confirmNumber)!;
      expect(await decideQrLogin(client, login.approveSecret, "bruker-1", answer && wrong)).toBe(
        "denied",
      );
      expect(
        await decideQrLogin(client, login.approveSecret, "bruker-1", login.confirmNumber),
      ).toBeNull();
      expect(await claimQrLogin(client, login.pollSecret)).toEqual({ status: "denied" });
    }
  });

  it("slutter å virke etter tre minutter, også når den alt er godkjent", async () => {
    const waiting = await open();
    const approved = await open();
    await decideQrLogin(client, approved.approveSecret, "bruker-1", approved.confirmNumber);
    vi.advanceTimersByTime(3 * 60_000 + 1000);
    expect(await findOpenQrLogin(client, waiting.approveSecret)).toBeNull();
    expect(
      await decideQrLogin(client, waiting.approveSecret, "bruker-1", waiting.confirmNumber),
    ).toBeNull();
    expect(await claimQrLogin(client, approved.pollSecret)).toEqual({ status: "expired" });
  });

  it("kan ikke hentes med det som står i QR-koden, og lagrer ingen hemmelighet i klartekst", async () => {
    const login = await open();
    await decideQrLogin(client, login.approveSecret, "bruker-1", login.confirmNumber);
    expect(await claimQrLogin(client, login.approveSecret)).toEqual({ status: "expired" });
    const stored = JSON.stringify(rows);
    expect(stored).not.toContain(login.approveSecret);
    expect(stored).not.toContain(login.pollSecret);
  });

  it("sier nei når for mange venter, og rydder bort de utløpte", async () => {
    for (let i = 0; i < 200; i++) await open();
    expect(await openQrLogin(client, "Safari på Mac")).toBeNull();
    vi.advanceTimersByTime(3 * 60_000 + 1000);
    expect(await openQrLogin(client, "Safari på Mac")).not.toBeNull();
    expect(rows).toHaveLength(1);
  });
});
