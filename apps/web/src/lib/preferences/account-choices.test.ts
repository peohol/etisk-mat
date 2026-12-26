import {
  defaultUserPreferences,
  type Allergen,
  type PreferenceUpdate,
  type UserPreferences,
} from "@etisk-mat/domain";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { withDeviceChanges } from "./changes";
import { toServerPreferences, type ServerPreferences } from "./types";

const savePreferences = vi.hoisted(() => vi.fn());
vi.mock("@/app/konto/preferences-actions", () => ({ savePreferences }));

const { flushChoices, forgetChoices, recordChoice, saveChoices, withMissingChoices } =
  await import("./account-choices");

const USER = "bruker-1";
const T0 = Date.parse("2026-12-26T10:00:00Z");

const store = new Map<string, string>();
vi.stubGlobal("window", {
  localStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  },
});

/** Kontoen slik den ligger lagret, og måtene en lagring fra PC-en (denne enheten) kan gå. */
let account: UserPreferences;
const lands = async ({ device, changes }: PreferenceUpdate) => {
  account = withDeviceChanges(account, device, changes);
  return { ok: true, savedAt: account.updatedAt };
};
const landsButAnswerIsLost = async (update: PreferenceUpdate) => {
  await lands(update);
  throw new Error("svaret kom ikke frem");
};
const fails = async () => {
  throw new Error("nettet er borte");
};

/** Siden slik tjeneren lager den nå. */
const loadPage = () => toServerPreferences(account)!;
/** Allergenene siden viser, med valgene enheten vet om. */
const shown = (page: ServerPreferences) =>
  (withMissingChoices(page, page) ?? page).ingredients.excludedAllergens;
const saved = () => account.ingredients.excludedAllergens;

async function choose(page: ServerPreferences, change: Record<string, unknown>) {
  recordChoice(page, change);
  saveChoices(USER);
  await vi.advanceTimersByTimeAsync(1000);
}
/** Neste side åpnes, og sender det kontoen mangler. */
async function openNextPage() {
  const page = loadPage();
  const visible = shown(page);
  saveChoices(USER);
  await vi.advanceTimersByTimeAsync(1000);
  return visible;
}
/** Et valg gjort på mobilen, på en side som er lastet nå. */
function chooseOnPhone(allergen: Allergen, avoid: boolean) {
  vi.advanceTimersByTime(1000);
  account = withDeviceChanges(account, "mobil", [
    {
      seq: Date.now(),
      basedOn: account.updatedAt,
      change: { [`allergen:${allergen}`]: avoid || null },
    },
  ]);
}

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  forgetChoices(USER);
  store.clear();
  account = defaultUserPreferences(USER, new Date(0).toISOString());
  savePreferences.mockReset().mockImplementation(lands);
});

describe("valg som gjøres rett før leseren går videre", () => {
  it("gjelder på neste side selv om lagringen ikke er ferdig", () => {
    savePreferences.mockReturnValue(new Promise(() => {}));
    recordChoice(loadPage(), { "allergen:sulfitt": true });
    saveChoices(USER);
    expect(savePreferences).toHaveBeenCalledTimes(1);
    expect(shown(loadPage())).toEqual(["sulfitt"]);
  });

  it("gjelder også når lagringen ble ferdig etter at tjeneren hadde laget neste side", async () => {
    const page = loadPage();
    await choose(page, { "allergen:sulfitt": true });
    expect(shown(page)).toEqual(["sulfitt"]);
    // En side som er laget etter lagringen, har valget med seg, og enheten kan glemme det.
    const next = loadPage();
    expect(withMissingChoices(next, next)).toBeNull();
    expect([...store.keys()].filter((key) => key.includes(USER))).toEqual([]);
  });

  it("lagres på neste side når lagringen feilet", async () => {
    savePreferences.mockImplementationOnce(fails);
    await choose(loadPage(), { "allergen:melk": true });
    expect(saved()).toEqual([]);
    expect(await openNextPage()).toEqual(["melk"]);
    expect(saved()).toEqual(["melk"]);
  });

  it("gjelder når svaret på forrige lagring gikk tapt", async () => {
    await choose(loadPage(), { "allergen:melk": true });
    const page = loadPage();
    savePreferences.mockImplementationOnce(landsButAnswerIsLost).mockImplementationOnce(fails);
    await choose(page, { "allergen:sulfitt": true });
    await choose(page, { "allergen:melk": null });
    expect(saved()).toEqual(["melk", "sulfitt"]);
    expect(await openNextPage()).toEqual(["sulfitt"]);
    expect(saved()).toEqual(["sulfitt"]);
  });

  it("gjelder også når klokken på enheten er stilt tilbake", async () => {
    await choose(loadPage(), { "allergen:melk": true });
    await choose(loadPage(), { "allergen:melk": null });
    await openNextPage();
    vi.setSystemTime(T0 - 24 * 60 * 60 * 1000);
    await choose(loadPage(), { "allergen:melk": true });
    expect(saved()).toEqual(["melk"]);
    expect(await openNextPage()).toEqual(["melk"]);
  });

  it("vises ikke for en annen bruker på samme enhet", () => {
    recordChoice(loadPage(), { "allergen:melk": true });
    expect(shown({ ...loadPage(), userId: "bruker-2" })).toEqual([]);
  });
});

describe("valg fra to enheter", () => {
  it("en side som har stått åpen, sender bare det nye valget", async () => {
    const page = loadPage();
    await choose(page, { "allergen:melk": true });
    chooseOnPhone("sulfitt", true);
    await choose(page, { "filter:sort": "health" });
    expect(savePreferences.mock.lastCall![0].changes).toMatchObject([
      { change: { "filter:sort": "health" } },
    ]);
    expect(saved()).toEqual(["melk", "sulfitt"]);
    expect(account.recipeFilters.sort).toBe("health");
  });

  it("et valg som sendes på nytt av seg selv, sletter ikke et valg fra mobilen", async () => {
    savePreferences.mockImplementationOnce(fails);
    await choose(loadPage(), { "allergen:soya": true });
    chooseOnPhone("melk", true);
    expect(await openNextPage()).toEqual(["melk", "soya"]);
    expect(saved()).toEqual(["melk", "soya"]);
  });

  it.each([
    ["feilet", fails],
    ["ble lagret uten svar", landsButAnswerIsLost],
  ])("fjerning på PC-en som %s, tar ikke bort det mobilen la til etterpå", async (_, outcome) => {
    await choose(loadPage(), { "allergen:melk": true });
    savePreferences.mockImplementationOnce(outcome);
    await choose(loadPage(), { "allergen:melk": null });
    chooseOnPhone("melk", false);
    chooseOnPhone("melk", true);
    expect(await openNextPage()).toEqual(["melk"]);
    expect(saved()).toEqual(["melk"]);
  });

  it("et bekreftet valg legges ikke til igjen etter at mobilen har fjernet det", async () => {
    const page = loadPage();
    await choose(page, { "allergen:melk": true });
    chooseOnPhone("melk", false);
    await choose(page, { "pantry:ing-agurk": true });
    expect(saved()).toEqual([]);
    expect(await openNextPage()).toEqual([]);
  });
});

describe("filtre som lagres etter en pause", () => {
  it("samles til én lagring, med det siste valget", async () => {
    const page = loadPage();
    for (const minHealth of [10, 20, 30]) {
      recordChoice(page, { "filter:minHealth": minHealth });
      saveChoices(USER, 600);
    }
    expect(savePreferences).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(600);
    expect(savePreferences).toHaveBeenCalledTimes(1);
    expect(savePreferences.mock.lastCall![0].changes).toHaveLength(1);
    expect(account.recipeFilters.minHealth).toBe(30);
  });

  it("kan lagres straks, og bare én gang", async () => {
    recordChoice(loadPage(), { "filter:minHealth": 10 });
    saveChoices(USER, 600);
    flushChoices();
    flushChoices();
    await vi.advanceTimersByTimeAsync(600);
    expect(savePreferences).toHaveBeenCalledTimes(1);
  });

  it("glemmes helt når leseren slår av «Husk»", async () => {
    recordChoice(loadPage(), { "allergen:melk": true });
    saveChoices(USER, 600);
    forgetChoices(USER);
    await vi.advanceTimersByTimeAsync(600);
    expect(savePreferences).not.toHaveBeenCalled();
    expect(shown(loadPage())).toEqual([]);
  });
});
