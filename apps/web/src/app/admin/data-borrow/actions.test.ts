import { beforeEach, describe, expect, it, vi } from "vitest";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";

// Server-action-testen isolerer selve handlingen ved å mocke admin-vakten, lager-fabrikkene og
// Next-cache. Vi verifiserer at et vellykket NÆRINGSLÅN lukker nærings-hintet best-effort (ADR 0150),
// uten at en feilende lukking blokkerer lagringen.

const upsert = vi.fn();
const deleteHint = vi.fn();

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/admin-auth", () => ({ assertAdminAction: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/supabase/ingredient-data-borrow", () => ({
  getIngredientDataBorrowRepository: () => ({ upsert }),
}));
vi.mock("@/lib/supabase/ingredient-gap-hint", () => ({
  getIngredientGapHintRepository: () => ({ delete: deleteHint }),
}));

import { saveDataBorrow } from "./actions";

// En ekte utlåner (Matvaretabellen) med både næring (helse-bevis) og en ekte låntaker.
const nutritionLender = matvaretabellenImport.evidence.find(
  (item) => item.subjectType === "ingredient" && item.dimension === "health" && Boolean(item.subjectId),
)?.subjectId as string;
const borrower = matvaretabellenImport.ingredients.find((i) => i.id !== nutritionLender)?.id as string;

const baseInput = {
  ingredientId: borrower,
  lenderId: nutritionLender,
  borrowNutrition: true,
  borrowDensity: false,
  rationale: "De to er like nok til å dele næring.",
};

describe("saveDataBorrow – lukking av nærings-hint", () => {
  beforeEach(() => {
    upsert.mockReset().mockResolvedValue(undefined);
    deleteHint.mockReset().mockResolvedValue(undefined);
  });

  it("lukker nærings-hintet når et næringslån lagres", async () => {
    const result = await saveDataBorrow(baseInput);
    expect(result).toEqual({ ok: true });
    expect(deleteHint).toHaveBeenCalledWith(borrower, "nutrition");
  });

  it("lukker IKKE hintet når lånet kun gjelder tetthet", async () => {
    const result = await saveDataBorrow({ ...baseInput, borrowNutrition: false, borrowDensity: true });
    expect(result).toEqual({ ok: true });
    expect(deleteHint).not.toHaveBeenCalled();
  });

  it("blokkerer ikke lagringen om lukkingen av hintet feiler", async () => {
    deleteHint.mockRejectedValueOnce(new Error("nettverksfeil"));
    const result = await saveDataBorrow(baseInput);
    expect(result).toEqual({ ok: true });
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it("lukker ikke hintet om selve lånet feiler", async () => {
    upsert.mockRejectedValueOnce(new Error("db nede"));
    const result = await saveDataBorrow(baseInput);
    expect(result.ok).toBe(false);
    expect(deleteHint).not.toHaveBeenCalled();
  });
});
