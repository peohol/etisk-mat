import { describe, expect, it } from "vitest";
import { isReadyStock } from "./readyStock";

describe("isReadyStock (#871)", () => {
  it.each(["Grønnsakskraft", "Kyllingkraft", "Kraft", "Oksebuljong", "Buljong, klar"])(
    "%s er ferdig kraft",
    (name) => expect(isReadyStock(name)).toBe(true),
  );
  it.each([
    "Buljongterning",
    "Buljongpulver",
    "Grønnsaksbuljong, konsentrert",
    "Kraftbein",
    "Grønnkål",
  ])("%s er det ikke", (name) => expect(isReadyStock(name)).toBe(false));
});
