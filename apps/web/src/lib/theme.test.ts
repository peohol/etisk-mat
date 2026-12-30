import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readTheme, saveTheme, THEME_KEY, THEME_SCRIPT } from "./theme";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

/** Tokenene i den første blokken med akkurat denne velgeren. */
function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {\n`);
  expect(start, selector).toBeGreaterThan(-1);
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(
    [...block.matchAll(/^\s*--em-([a-z0-9-]+):\s*([^;]+);/gm)].map(([, name, value]) => [
      name!,
      value!,
    ]),
  );
}
const isColor = (value: string) => /^(#|rgba?\(|\d+, \d+, \d+$)/.test(value);
const LIGHT = tokens(".em-app");
const DARK = tokens('html[data-theme="dark"] .em-app');

/** Kontrast etter WCAG 2.2. */
function contrast(a: string, b: string): number {
  const [low, high] = [a, b]
    .map((hex) => {
      const [red, green, blue] = [1, 3, 5].map((at) => {
        const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
    })
    .sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
}

describe("fargene i mørk modus", () => {
  it("finnes for alle fargene i lys modus", () => {
    const colors = Object.keys(LIGHT).filter((name) => isColor(LIGHT[name]!));
    expect(colors.length).toBeGreaterThan(25);
    expect(colors.filter((name) => !DARK[name])).toEqual([]);
  });

  it("måler kontrast riktig", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2); // WebAIM
  });

  const readable = [
    ...["ink", "ink-2", "ink-3", "accent-fg", "accent-ink", "data-ink", "title", "danger"].flatMap(
      (text) => ["bg", "surface", "surface-2", "surface-sunken"].map((on) => [text, on] as const),
    ),
    ...["accent-ink:accent-soft", "data-ink:data-soft", "warn-ink:warn-soft"].map(
      (pair) => pair.split(":") as [string, string],
    ),
    ["good", "good-soft"],
    ["danger", "danger-soft"],
    ["surface", "ink"],
    ["surface", "danger"],
  ] as const;
  it.each(readable)("%s kan leses på %s", (text, on) => {
    expect(contrast(DARK[text]!, DARK[on]!)).toBeGreaterThanOrEqual(4.5);
  });

  it("gir lesbar hvit skrift på den grønne knappen", () => {
    expect(contrast("#ffffff", DARK.accent!)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["scale-low", "scale-mid", "scale-high", "scale-preliminary"])(
    "%s skiller seg fra flaten og sporet i ringen",
    (name) => {
      for (const on of ["bg", "surface", "surface-sunken"]) {
        expect(contrast(DARK[name]!, DARK[on]!)).toBeGreaterThanOrEqual(3);
      }
    },
  );
});

describe("valget av modus", () => {
  /** En nettleser som er akkurat stor nok til skriptet. */
  function browser({ dark = false, saved = null as string | null, blocked = false } = {}) {
    const store = new Map(saved === null ? [] : [[THEME_KEY, saved]]);
    const denied = () => {
      throw new Error("Lagring er slått av");
    };
    const device = Object.assign(new EventTarget(), { matches: dark });
    const page = Object.assign(new EventTarget(), {
      matchMedia: () => device,
      document: { documentElement: { dataset: {} as Record<string, string> } },
      localStorage: blocked
        ? { getItem: denied, setItem: denied, removeItem: denied }
        : {
            getItem: (key: string) => store.get(key) ?? null,
            setItem: (key: string, value: string) => void store.set(key, value),
          },
    });
    vi.stubGlobal("window", page);
    new Function("matchMedia", "document", "localStorage", "addEventListener", THEME_SCRIPT)(
      page.matchMedia,
      page.document,
      page.localStorage,
      page.addEventListener.bind(page),
    );
    return {
      theme: () => page.document.documentElement.dataset.theme,
      setDevice(matches: boolean) {
        device.matches = matches;
        device.dispatchEvent(new Event("change"));
      },
    };
  }
  afterEach(() => vi.unstubAllGlobals());

  it("følger enheten til noe er valgt, også når den bytter", () => {
    const { theme, setDevice } = browser({ dark: true });
    expect([theme(), readTheme()]).toEqual(["dark", "auto"]);
    setDevice(false);
    expect(theme()).toBe("light");
  });

  it("husker valget og lar det gå foran enheten", () => {
    const { theme, setDevice } = browser({ dark: true, saved: "light" });
    expect([theme(), readTheme()]).toEqual(["light", "light"]);
    saveTheme("dark");
    setDevice(false);
    expect([theme(), readTheme()]).toEqual(["dark", "dark"]);
    saveTheme("auto");
    expect([theme(), readTheme()]).toEqual(["light", "auto"]);
  });

  it("tåler ugyldig lagret verdi", () => {
    expect(browser({ saved: "lilla" }).theme()).toBe("light");
    expect(readTheme()).toBe("auto");
  });

  it("virker i fanen selv om nettleseren nekter lagring", () => {
    const { theme } = browser({ blocked: true });
    saveTheme("dark");
    expect(theme()).toBe("dark");
  });
});
