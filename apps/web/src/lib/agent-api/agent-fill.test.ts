import { describe, expect, it } from "vitest";
import {
  agentEnvironmentEvidence,
  agentEnvironmentLookupKey,
  describeEnvironmentLookup,
  isAgentEnvironmentFill,
  isSameAgentEnvironmentFill,
  isSameAgentWelfareFill,
} from "./agent-fill";
import { pooreNemecekProducts } from "@etisk-mat/impact";

const RATIONALE = "Ingefær er en rotstokk; nærmeste kategori i snapshotet.";

describe("agentfylling kjennes igjen før den fjernes", () => {
  it("uendret miljøfylling kjennes igjen, også om navnet er endret", () => {
    const stored = agentEnvironmentEvidence("ing-x", "Ingefær", "Root Vegetables", RATIONALE);
    expect(stored.length).toBeGreaterThan(0);
    expect(stored.every((item) => item.notes?.includes("Valgt av agent"))).toBe(true);
    expect(isSameAgentEnvironmentFill(stored, "ing-x", "Root Vegetables", RATIONALE)).toBe(true);
  });

  it("leser kategorien agenten valgte, også når den inneholder punktum eller parentes", () => {
    for (const { product } of pooreNemecekProducts) {
      expect(
        agentEnvironmentLookupKey(agentEnvironmentEvidence("ing-x", "X", product, RATIONALE)),
      ).toBe(product);
    }
    expect(agentEnvironmentLookupKey([])).toBeNull();
  });

  it("AGRIBALYSE-rader kan velges, kjennes igjen og beskrives (#683)", () => {
    const stored = agentEnvironmentEvidence("ing-x", "Lønnesirup", "agb:31034", RATIONALE);
    // Klimatallet er lest for hånd fra raden «Sirop d'érable» i AGRIBALYSE 3.2.
    expect(stored.find((item) => item.valueUnit === "kg_co2e")?.value).toBe(2.3);
    expect(stored.every((item) => item.source.sourceRecordId === "src-agribalyse")).toBe(true);
    expect(stored.every((item) => !item.claim.includes(RATIONALE))).toBe(true);
    expect(isAgentEnvironmentFill(stored)).toBe(true);
    expect(agentEnvironmentLookupKey(stored)).toBe("agb:31034");
    expect(isSameAgentEnvironmentFill(stored, "ing-x", "agb:31034", RATIONALE)).toBe(true);
    expect(isSameAgentEnvironmentFill(stored, "ing-x", "agb:31008", RATIONALE)).toBe(false);
    expect(describeEnvironmentLookup("agb:31034")).toContain("Sirop d'érable");
    expect(describeEnvironmentLookup("Cheese")).toContain("Poore & Nemecek");
    expect(describeEnvironmentLookup("agb:0")).toBeNull();
    expect(() => agentEnvironmentEvidence("ing-x", "X", "agb:0", RATIONALE)).toThrow();
  });

  it("P&N-valg får avskogingsrisiko, og økotoksisitet fra AGRIBALYSE-raden (#801)", () => {
    const key = "Cheese+agb:19590";
    const stored = agentEnvironmentEvidence("ing-x", "Mozzarella", key, RATIONALE);
    const value = (unit: string) => stored.find((item) => item.valueUnit === unit)?.value;
    // Lest i kildefilene: «Cheese» i P&N (2018, datasett S2, Mean) og «Mozzarella au lait de vache» i
    // AGRIBALYSE 3.2. Ost har moderat risiko (soyafôr), 55 av 100 i rubrikken (ADR 0044).
    expect(value("kg_co2e")).toBeCloseTo(23.88, 2);
    expect(value("ctue_ecotox")).toBe(55.4);
    expect(value("biodiversity_risk")).toBe(55);
    expect(stored).toHaveLength(7);
    expect(isAgentEnvironmentFill(stored)).toBe(true);
    expect(agentEnvironmentLookupKey(stored)).toBe(key);
    expect(isSameAgentEnvironmentFill(stored, "ing-x", key, RATIONALE)).toBe(true);
    expect(isSameAgentEnvironmentFill(stored, "ing-x", "Cheese", RATIONALE)).toBe(false);
    expect(describeEnvironmentLookup(key)).toMatch(/«Cheese», med økotoksisitet fra .*19590/);
  });

  it("en fylling kjennes igjen når bare den faste kildeteksten er endret siden", () => {
    const key = "Cheese+agb:19590";
    const stored = agentEnvironmentEvidence("ing-x", "Fersk mozzarella", key, RATIONALE);
    expect(stored.some((item) => item.notes?.includes("mangler en forsvarlig"))).toBe(false);
    const olderText = stored.map((item) => ({
      ...item,
      notes: `Eldre tekst. ${item.notes?.slice(item.notes.indexOf("Valgt av agent: "))}`,
    }));
    expect(isSameAgentEnvironmentFill(olderText, "ing-x", key, RATIONALE)).toBe(true);
  });

  it("avokado får moderat risiko uansett P&N-valg, og fyllingen kan underkjennes (#805)", () => {
    // AGRIBALYSE 13004 er avokado. Moderat er 55 av 100, som Kunnskap avgjorde.
    const key = "Other Fruit+agb:13004";
    const stored = agentEnvironmentEvidence("ing-x", "Avokado, moden", key, RATIONALE);
    const risk = stored.find((item) => item.valueUnit === "biodiversity_risk");
    expect(risk?.value).toBe(55);
    expect(isSameAgentEnvironmentFill(stored, "ing-x", key, RATIONALE)).toBe(true);
    // Et trinn som ikke bærer agentmerknaden, er lagt inn av andre.
    const editedRisk = stored.map((item) =>
      item === risk ? { ...item, notes: "Redaktør" } : item,
    );
    expect(isSameAgentEnvironmentFill(editedRisk, "ing-x", key, RATIONALE)).toBe(false);
  });

  it("en fylling fra før #801, uten avskogingsrisiko, kan fortsatt trekkes tilbake", () => {
    const old = agentEnvironmentEvidence("ing-x", "Mozzarella", "Cheese", RATIONALE).filter(
      (item) => item.valueUnit !== "biodiversity_risk",
    );
    expect(old).toHaveLength(5);
    expect(isSameAgentEnvironmentFill(old, "ing-x", "Cheese", RATIONALE)).toBe(true);
    expect(isSameAgentEnvironmentFill(old, "ing-x", "Milk", RATIONALE)).toBe(false);
  });

  it("produkter uten regel i rubrikken får ingen gjettet avskogingsrisiko", () => {
    const cassava = agentEnvironmentEvidence("ing-x", "Maniok", "Cassava+agb:13005", RATIONALE);
    expect(cassava.some((item) => item.valueUnit === "biodiversity_risk")).toBe(false);
  });

  it("redaktøren kan bare fjerne klimatall som alle er lagt inn av en agent", () => {
    const stored = agentEnvironmentEvidence("ing-x", "Ingefær", "Root Vegetables", RATIONALE);
    expect(isAgentEnvironmentFill(stored)).toBe(true);
    expect(isAgentEnvironmentFill([])).toBe(false);
    const edited = stored.map((item, index) =>
      index === 0 ? { ...item, notes: "Lagt inn av redaktør." } : item,
    );
    expect(isAgentEnvironmentFill(edited)).toBe(false);
  });

  it("endret eller annen miljøfylling kjennes ikke igjen", () => {
    const stored = agentEnvironmentEvidence("ing-x", "Ingefær", "Root Vegetables", RATIONALE);
    expect(isSameAgentEnvironmentFill(stored, "ing-x", "Potatoes", RATIONALE)).toBe(false);
    expect(
      isSameAgentEnvironmentFill(stored, "ing-x", "Root Vegetables", "Annen begrunnelse."),
    ).toBe(false);
    // En redaktør har endret ett tall eller fjernet ett bevis.
    const edited = stored.map((item, index) => (index === 0 ? { ...item, value: 999 } : item));
    expect(isSameAgentEnvironmentFill(edited, "ing-x", "Root Vegetables", RATIONALE)).toBe(false);
    expect(isSameAgentEnvironmentFill(stored.slice(1), "ing-x", "Root Vegetables", RATIONALE)).toBe(
      false,
    );
    // Admin-godkjent P&N uten agentmerknad.
    const adminStored = stored.map((item) => ({ ...item, notes: "Admin" }));
    expect(isSameAgentEnvironmentFill(adminStored, "ing-x", "Root Vegetables", RATIONALE)).toBe(
      false,
    );
  });

  it("kildedyr: bare samme dyr og begrunnelse regnes som agentens fylling", () => {
    expect(
      isSameAgentWelfareFill({ sourceAnimal: "and", rationale: RATIONALE }, "and", RATIONALE),
    ).toBe(true);
    expect(
      isSameAgentWelfareFill(
        { sourceAnimal: "and", rationale: "Redaktørens tekst." },
        "and",
        RATIONALE,
      ),
    ).toBe(false);
    expect(
      isSameAgentWelfareFill({ sourceAnimal: "gris", rationale: RATIONALE }, "and", RATIONALE),
    ).toBe(false);
    expect(isSameAgentWelfareFill(undefined, "and", RATIONALE)).toBe(false);
  });
});
