import { describe, expect, it } from "vitest";
import {
  formatPriceLookupKey,
  parseMarkedPriceLookupKey,
  parsePriceLookupKey,
  parseStoreProduct,
  PRICE_LOOKUP_KEY_MAX_LENGTH,
  PRICE_LOOKUP_MAX_CODES,
} from "./priceLookup";

describe("prisoppslag (lookupKey)", () => {
  it("leser strekkoder med merke, og eldre oppslag uten", () => {
    expect(parsePriceLookupKey(" 7038010000737:hel , 73110410:Renset ")).toEqual([
      { codes: ["7038010000737"], itemForm: "whole" },
      { codes: ["73110410"], itemForm: "edible" },
    ]);
    expect(parsePriceLookupKey("7038010000737,73110410")).toEqual([
      { codes: ["7038010000737"] },
      { codes: ["73110410"] },
    ]);
  });

  it("leser varer uten strekkode med butikken, og samme vare under flere koder (#639)", () => {
    const key = "5251@JOKER_NO+10265@SPAR_NO+2000474700008:hel,5103@JOKER_NO:hel";
    const items = [
      { codes: ["5251@JOKER_NO", "10265@SPAR_NO", "2000474700008"], itemForm: "whole" as const },
      { codes: ["5103@JOKER_NO"], itemForm: "whole" as const },
    ];
    expect(parsePriceLookupKey(key.replaceAll("+", " + "))).toEqual(items);
    expect(formatPriceLookupKey(items)).toBe(key);
    expect(parseStoreProduct("5103@JOKER_NO")).toEqual({ productId: 5103, storeCode: "JOKER_NO" });
  });

  it("avviser korte butikkoder uten butikk, tomme ledd og samme kode to ganger (#639)", () => {
    for (const key of [
      "4747:hel",
      "4747",
      "5103@:hel",
      "@JOKER_NO:hel",
      "0@JOKER_NO:hel",
      "5103@Joker butikk:hel",
      "5103@JOKER_NO+:hel",
      "5103@JOKER_NO+5103@JOKER_NO:hel",
      "5103@JOKER_NO:hel,5251@JOKER_NO+5103@JOKER_NO:hel",
      `${Array.from({ length: PRICE_LOOKUP_MAX_CODES + 1 }, (_, i) => `${i + 1}@KIWI`).join("+")}:hel`,
    ]) {
      expect(parsePriceLookupKey(key), key).toBeNull();
    }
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
      Array.from({ length: PRICE_LOOKUP_MAX_CODES + 1 }, (_, i) => `7038010000${700 + i}`).join(
        ",",
      ),
    ]) {
      expect(parsePriceLookupKey(key), key).toBeNull();
    }
  });

  it("det lengste gyldige oppslaget får plass, og skrives slik det leses", () => {
    const items = Array.from({ length: PRICE_LOOKUP_MAX_CODES }, (_, i) => ({
      // Lengste mulige butikkvare: ni sifre og tjue tegn i butikkoden.
      codes: [`${100_000_000 + i}@${"A".repeat(20)}`],
      itemForm: "edible" as const,
    }));
    const key = formatPriceLookupKey(items);
    expect(key.replaceAll(",", ", ").length).toBeLessThanOrEqual(PRICE_LOOKUP_KEY_MAX_LENGTH);
    // Grensen i databasen (`lookup_key`).
    expect(PRICE_LOOKUP_KEY_MAX_LENGTH).toBeLessThanOrEqual(500);
    expect(parseMarkedPriceLookupKey(key)).toEqual(items);
  });
});
