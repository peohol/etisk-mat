import { describe, expect, it } from "vitest";
import {
  agentEnvironmentEvidence,
  agentEnvironmentProduct,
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
        agentEnvironmentProduct(agentEnvironmentEvidence("ing-x", "X", product, RATIONALE)),
      ).toBe(product);
    }
    expect(agentEnvironmentProduct([])).toBeNull();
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
