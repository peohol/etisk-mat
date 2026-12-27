import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EQUIPMENT_CATEGORIES } from "@etisk-mat/domain";
import { iconDrawing, type IconName } from "./Icon";
import { DETAIL_DIMENSIONS } from "./score-logic";
import drawings from "./icons/drawings.generated.json";

const sprite = readFileSync(new URL("./icons/icons.svg", import.meta.url), "utf8");
const inSprite = new Set([...sprite.matchAll(/<symbol id="([^"]+)"/g)].map(([, id]) => id));
const names = Object.keys(drawings) as IconName[];

describe("ikonene", () => {
  it("har en tegning i ikonfila for alle navn, størrelser og toner", () => {
    const missing = names
      .flatMap((name) =>
        [12, 18, 24].flatMap((size) => [
          iconDrawing(name, size, "color"),
          iconDrawing(name, size, "mono"),
        ]),
      )
      .filter((id) => !inSprite.has(id));
    expect(missing).toEqual([]);
  });

  it("har en tegning på papir for alt som står på en skårrute", () => {
    for (const name of [...DETAIL_DIMENSIONS, "price"] as IconName[]) {
      expect(inSprite).toContain(iconDrawing(name, 20, "tile"));
    }
  });

  it("dekker utstyrskategoriene", () => {
    for (const { icon } of EQUIPMENT_CATEGORIES) expect(names).toContain(icon);
  });

  it("er ensfarget når det er lite, forenklet i midten og fullt når det er stort", () => {
    expect(iconDrawing("book", 13, "color")).toBe("book-mono");
    expect(iconDrawing("book", 18, "color")).toBe("book-small");
    expect(iconDrawing("book", 22, "color")).toBe("book");
    expect(iconDrawing("close", 12, "color")).toBe("close");
  });
});
