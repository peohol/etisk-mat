import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const upsert = vi.fn();
vi.mock("@/lib/supabase/ingredient-welfare-source", () => ({
  getIngredientWelfareSourceRepository: () => ({ upsert }),
}));

const { isLastingWelfareGap, storeWelfareSource, welfareSourceIneligibility } =
  await import("./welfare-source-store");
const { FOREIGN_DAIRY_PROXY_NOTE, isSameAgentWelfareFill } = await import("./agent-api/agent-fill");

const PARMESAN = "ing-mvt-parmesan";

describe("importert meieri og stedfortreder-regelen (ADR 0190 pkt. 7)", () => {
  beforeEach(() => upsert.mockReset());

  it("er blokkert uten regel og fyllbart med regel", () => {
    expect(welfareSourceIneligibility(PARMESAN)).toMatch(/utenlandsk meieriprodukt/);
    expect(welfareSourceIneligibility(PARMESAN, { foreignDairyProxyAllowed: true })).toBeNull();
  });

  it("lagrer ikke uten regel", async () => {
    const result = await storeWelfareSource({
      ingredientId: PARMESAN,
      sourceAnimal: "melkeku",
      rationale: "Parmesan er laget av kumelk.",
    });
    expect(result).toMatchObject({ ok: false, code: "ineligible" });
    expect(upsert).not.toHaveBeenCalled();
  });

  it("med regel er bare melkeku lov", async () => {
    const result = await storeWelfareSource(
      { ingredientId: PARMESAN, sourceAnimal: "sau", rationale: "Feil dyr." },
      { foreignDairyProxyAllowed: true },
    );
    expect(result).toMatchObject({ ok: false, code: "invalid_lookup" });
    expect(upsert).not.toHaveBeenCalled();
  });

  it("med regel lagres melkeku med fast stedfortreder-merknad foran begrunnelsen", async () => {
    const result = await storeWelfareSource(
      {
        ingredientId: PARMESAN,
        sourceAnimal: "melkeku",
        rationale: "Parmesan er laget av kumelk.",
      },
      { foreignDairyProxyAllowed: true },
    );
    expect(result).toEqual({ ok: true, sourceAnimal: "melkeku" });
    expect(upsert).toHaveBeenCalledWith({
      ingredientId: PARMESAN,
      sourceAnimal: "melkeku",
      rationale: `${FOREIGN_DAIRY_PROXY_NOTE} Parmesan er laget av kumelk.`,
    });
    // Kontrollen må kunne kjenne igjen og fjerne fyllingen ut fra agentens opprinnelige begrunnelse.
    const stored = upsert.mock.calls[0]?.[0];
    expect(isSameAgentWelfareFill(stored, "melkeku", "Parmesan er laget av kumelk.")).toBe(true);
    expect(isSameAgentWelfareFill(stored, "melkeku", "En annen begrunnelse.")).toBe(false);
  });
});

describe("animalske varer uten kildedyr (#714)", () => {
  it.each(["ing-mvt-honning", "ing-mvt-majones"])("%s kan ikke få et kildedyr", async (id) => {
    expect(welfareSourceIneligibility(id)).toMatch(/ingen velferdskilde som gjelder den/);
    const result = await storeWelfareSource({
      ingredientId: id,
      sourceAnimal: "verpehøne",
      rationale: "Inneholder egg.",
    });
    expect(result).toMatchObject({ ok: false, code: "ineligible" });
  });

  it("en plante sies fortsatt å ikke være animalsk", () => {
    expect(welfareSourceIneligibility("ing-mvt-gulrot")).toMatch(/ikke animalsk/);
  });
});

describe("isLastingWelfareGap (#756)", () => {
  const gap = (ingredientId: string, category: string) => ({
    ingredientId,
    slug: ingredientId,
    category,
  });

  it("honning kan aldri få et kildedyr, så hullet stopper ikke «Gjør synlig»", () => {
    expect(isLastingWelfareGap(gap("ing-mvt-honning", "tørrvare"), [])).toBe(true);
  });

  it("oksekjøtt skal ha skåren for storfe, så hullet stopper til den er lagt inn (#760)", () => {
    expect(isLastingWelfareGap(gap("ing-oksekjott", "kjøtt"), [])).toBe(false);
  });
});
