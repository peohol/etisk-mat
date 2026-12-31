import { describe, expect, it } from "vitest";
import {
  completesLoginCode,
  friendlyAuthError,
  isSendLimit,
  normalizeEmail,
  normalizeLoginCode,
} from "./login-code";

describe("normalizeLoginCode", () => {
  it("godtar koden med mellomrom og bindestrek, slik den kan bli limt inn", () => {
    expect(normalizeLoginCode("12345678")).toBe("12345678");
    expect(normalizeLoginCode(" 1234 5678\n")).toBe("12345678");
    expect(normalizeLoginCode("123-456")).toBe("123456");
  });

  it.each(["", "12345", "12345678901", "12a456", null, undefined, 123456])("avviser %s", (raw) => {
    expect(normalizeLoginCode(raw)).toBeNull();
  });
});

describe("completesLoginCode", () => {
  it.each([
    ["", "12345678"],
    ["1234567", "12345678"],
    ["", " 1234 5678 "],
    ["12345678", "87654321"],
  ])("fra «%s» til «%s» er koden komplett", (previous, current) => {
    expect(completesLoginCode(previous, current)).toBe(true);
  });

  it.each([
    ["123456", "1234567"],
    ["12345678", "12345678 "],
    ["12345678", "1234567"],
    ["12345678", "123456789"],
    ["", "1234567a"],
  ])("fra «%s» til «%s» sendes ingenting", (previous, current) => {
    expect(completesLoginCode(previous, current)).toBe(false);
  });
});

describe("normalizeEmail", () => {
  it("fjerner mellomrom og store bokstaver, som mobiltastaturet ofte legger til", () => {
    expect(normalizeEmail(" Navn@Example.test ")).toBe("navn@example.test");
  });

  it.each(["", "navn", "navn@", "navn@example", "to ord@example.test", null])(
    "avviser %s",
    (raw) => {
      expect(normalizeEmail(raw)).toBeNull();
    },
  );
});

describe("feilmeldinger", () => {
  it("skiller en sperre på utsending fra en feil kode", () => {
    const wait = { code: "over_email_send_rate_limit", message: "email rate limit exceeded" };
    const wrong = { code: "otp_expired", message: "Token has expired or is invalid" };
    expect(isSendLimit(wait)).toBe(true);
    expect(isSendLimit(wrong)).toBe(false);
    expect(friendlyAuthError(wrong)).toMatch(/feil eller utløpt/);
  });

  it("viser aldri en ukjent teknisk melding", () => {
    expect(friendlyAuthError({ code: "unexpected_failure", message: "pq: relation x" })).toBe(
      "Noe gikk galt. Prøv igjen.",
    );
  });
});
