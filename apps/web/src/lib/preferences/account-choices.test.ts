import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PREFERENCES, type PersistedPreferences } from "./types";

const savePreferences = vi.hoisted(() => vi.fn());
vi.mock("@/app/konto/preferences-actions", () => ({ savePreferences }));

const { choicesMissingFrom, flushChoices, forgetChoices, recordChoice, saveChoices } =
  await import("./account-choices");

const T0 = Date.parse("2026-12-26T10:00:00Z");
const iso = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();
const page = (savedAt: string) => ({ userId: "bruker-1", savedAt });
const avoiding = (...excludedAllergens: ("melk" | "sulfitt")[]) => ({
  ingredients: { ...DEFAULT_PREFERENCES.ingredients, excludedAllergens },
});

const store = new Map<string, string>();
vi.stubGlobal("window", {
  localStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  },
});

/** Lar svaret på en lagring komme frem. */
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  forgetChoices("bruker-1");
  store.clear();
  savePreferences.mockReset().mockResolvedValue({ ok: true, savedAt: iso(1) });
});

describe("valg som gjøres rett før leseren går videre", () => {
  it("gjelder på neste side selv om lagringen ikke er ferdig", () => {
    savePreferences.mockReturnValue(new Promise(() => {}));
    recordChoice(page(iso(0)), avoiding("sulfitt"));
    saveChoices("bruker-1");
    expect(savePreferences).toHaveBeenCalledTimes(1);
    expect(choicesMissingFrom(page(iso(0)))).toEqual(avoiding("sulfitt"));
  });

  it("gjelder også når lagringen ble ferdig etter at tjeneren hadde laget neste side", async () => {
    recordChoice(page(iso(0)), avoiding("sulfitt"));
    saveChoices("bruker-1");
    await settle();
    expect(choicesMissingFrom(page(iso(0)))).toEqual(avoiding("sulfitt"));
    // En side som er laget etter lagringen, har valget med seg, og enheten kan glemme det.
    expect(choicesMissingFrom(page(iso(1)))).toBeNull();
    expect(store.size).toBe(0);
  });

  it("ligger på enheten når lagringen feiler, og følger med neste lagring", async () => {
    savePreferences.mockRejectedValueOnce(new Error("nettet er borte"));
    recordChoice(page(iso(0)), avoiding("melk"));
    saveChoices("bruker-1");
    await settle();
    expect(choicesMissingFrom(page(iso(0)))).toEqual(avoiding("melk"));

    recordChoice(page(iso(0)), { pantryIngredientIds: ["ing-agurk"] });
    saveChoices("bruker-1");
    expect(savePreferences).toHaveBeenLastCalledWith({
      ...avoiding("melk"),
      pantryIngredientIds: ["ing-agurk"],
    } satisfies Partial<PersistedPreferences>);
  });

  it("svaret på en eldre lagring bekrefter ikke et nyere valg", async () => {
    let answer = (_: unknown) => {};
    savePreferences.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    recordChoice(page(iso(0)), avoiding("melk"));
    saveChoices("bruker-1");
    savePreferences.mockReturnValue(new Promise(() => {}));
    recordChoice(page(iso(0)), avoiding("melk", "sulfitt"));
    saveChoices("bruker-1");
    answer({ ok: true, savedAt: iso(1) });
    await settle();
    expect(choicesMissingFrom(page(iso(1)))).toEqual(avoiding("melk", "sulfitt"));
  });
});

describe("valg som aldri ble bekreftet", () => {
  beforeEach(() => recordChoice(page(iso(0)), avoiding("melk")));

  it("skriver ikke over noe som er lagret senere fra en annen enhet", () => {
    expect(choicesMissingFrom(page(iso(5)), T0 + 60 * 60_000)).toBeNull();
  });

  it("gjelder fortsatt når kontoen ikke er endret siden", () => {
    expect(choicesMissingFrom(page(iso(0)), T0 + 60 * 60_000)).toEqual(avoiding("melk"));
  });

  it("vises ikke for en annen bruker på samme enhet", () => {
    expect(choicesMissingFrom({ userId: "bruker-2", savedAt: iso(0) })).toBeNull();
  });
});

describe("filtre som lagres etter en pause", () => {
  it("samles til én lagring, med det siste valget", async () => {
    recordChoice(page(iso(0)), { pantryIngredientIds: ["a"] });
    saveChoices("bruker-1", 600);
    recordChoice(page(iso(0)), { pantryIngredientIds: ["a", "b"] });
    saveChoices("bruker-1", 600);
    expect(savePreferences).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(600);
    expect(savePreferences.mock.calls).toEqual([[{ pantryIngredientIds: ["a", "b"] }]]);
  });

  it("kan lagres straks, og bare én gang", async () => {
    recordChoice(page(iso(0)), { pantryIngredientIds: ["a"] });
    saveChoices("bruker-1", 600);
    flushChoices();
    flushChoices();
    await vi.advanceTimersByTimeAsync(600);
    expect(savePreferences).toHaveBeenCalledTimes(1);
  });

  it("glemmes helt når leseren slår av «Husk»", async () => {
    recordChoice(page(iso(0)), { pantryIngredientIds: ["a"] });
    saveChoices("bruker-1", 600);
    forgetChoices("bruker-1");
    await vi.advanceTimersByTimeAsync(600);
    expect(savePreferences).not.toHaveBeenCalled();
    expect(choicesMissingFrom(page(iso(0)))).toBeNull();
  });
});
