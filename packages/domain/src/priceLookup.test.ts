import { describe, expect, it } from "vitest";
import {
  formatPriceLookupKey,
  parseMarkedPriceLookupKey,
  parsePriceLookupKey,
  PRICE_LOOKUP_KEY_MAX_LENGTH,
  PRICE_LOOKUP_MAX_EANS,
} from "./priceLookup";

describe("prisoppslag (lookupKey)", () => {
  it("leser strekkoder med merke, og eldre oppslag uten", () => {
    expect(parsePriceLookupKey(" 7038010000737:hel , 73110410:Renset ")).toEqual([
      { ean: "7038010000737", itemForm: "whole" },
      { ean: "73110410", itemForm: "edible" },
    ]);
    expect(parsePriceLookupKey("7038010000737,73110410")).toEqual([
      { ean: "7038010000737" },
      { ean: "73110410" },
    ]);
  });

  it("et nytt oppslag må ha merke på hver vare", () => {
    expect(parseMarkedPriceLookupKey("7038010000737:hel,73110410:renset")).toHaveLength(2);
    expect(parseMarkedPriceLookupKey("7038010000737:hel,73110410")).toBeNull();
    expect(parseMarkedPriceLookupKey("7038010000737")).toBeNull();
  });

  it("avviser tall som ikke er strekkoder, ukjente merker, duplikater og for mange", () => {
    for (const key of [
      "39,90",
      "Cheese",
      "",
      "7038010000737:halv",
      "7038010000737:",
      "7038010000737:hel:renset",
      "7038010000737:hel,7038010000737:renset",
      Array.from({ length: PRICE_LOOKUP_MAX_EANS + 1 }, (_, i) => `7038010000${700 + i}`).join(","),
    ]) {
      expect(parsePriceLookupKey(key), key).toBeNull();
    }
  });

  it("det lengste gyldige oppslaget får plass, og skrives slik det leses", () => {
    const items = Array.from({ length: PRICE_LOOKUP_MAX_EANS }, (_, i) => ({
      ean: `${10_000_000_000_000 + i}`,
      itemForm: "edible" as const,
    }));
    const key = formatPriceLookupKey(items);
    expect(key.replaceAll(",", ", ").length).toBeLessThanOrEqual(PRICE_LOOKUP_KEY_MAX_LENGTH);
    expect(parseMarkedPriceLookupKey(key)).toEqual(items);
  });
});
