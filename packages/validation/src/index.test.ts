import { describe, expect, it } from "vitest";
import { z } from "zod";
import { formatIssues, validate, validateOrThrow, ValidationError } from "./index";

const schema = z.object({
  name: z.string().min(1),
  age: z.number().int().nonnegative(),
});

describe("validate", () => {
  it("returnerer ok for gyldige data", () => {
    const res = validate(schema, { name: "Kari", age: 30 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.name).toBe("Kari");
    }
  });

  it("returnerer issues for ugyldige data", () => {
    const res = validate(schema, { name: "", age: -1 });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.issues.length).toBeGreaterThan(0);
      expect(formatIssues(res.issues)).toContain("name");
    }
  });
});

describe("validateOrThrow", () => {
  it("returnerer data for gyldige data", () => {
    const data = validateOrThrow(schema, { name: "Ola", age: 0 });
    expect(data.age).toBe(0);
  });

  it("kaster ValidationError ved ugyldige data", () => {
    expect(() => validateOrThrow(schema, { name: "" }, "test")).toThrow(ValidationError);
  });
});
