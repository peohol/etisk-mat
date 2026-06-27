import { describe, expect, it } from "vitest";
import { stripSslModeFromConnectionString } from "./migratePgExecutor";

describe("stripSslModeFromConnectionString", () => {
  it("fjerner sslmode slik at vår eksplisitte ssl-opsjon gjelder (Supabase-pooler)", () => {
    const input =
      "postgresql://postgres.ref:pwd@aws-0-eu-north-1.pooler.supabase.com:5432/postgres?sslmode=require";
    const result = stripSslModeFromConnectionString(input);
    expect(result).not.toContain("sslmode");
    expect(result).toContain("aws-0-eu-north-1.pooler.supabase.com:5432");
    expect(result).toContain("postgres.ref");
  });

  it("beholder andre query-parametre og fjerner kun sslmode/ssl", () => {
    const input =
      "postgresql://postgres:pwd@db.ref.supabase.co:5432/postgres?sslmode=require&application_name=migrate";
    const result = stripSslModeFromConnectionString(input);
    expect(result).not.toContain("sslmode");
    expect(result).toContain("application_name=migrate");
  });

  it("er en no-op når sslmode mangler", () => {
    const input = "postgresql://postgres:pwd@db.ref.supabase.co:5432/postgres";
    expect(stripSslModeFromConnectionString(input)).toBe(input);
  });

  it("returnerer ugyldig URL uendret (pg gir tydelig feil senere)", () => {
    const input = "ikke en url";
    expect(stripSslModeFromConnectionString(input)).toBe(input);
  });
});
