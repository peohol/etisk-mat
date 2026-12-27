import { describe, expect, it } from "vitest";
import { createQrLogin, describeDevice, hashQrSecret } from "./qr-login";

describe("createQrLogin", () => {
  it("gir to ulike hemmeligheter og tre ulike tosifrede tall, der ett er det riktige", () => {
    for (let i = 0; i < 200; i++) {
      const login = createQrLogin();
      expect(login.approveSecret).not.toBe(login.pollSecret);
      expect(login.approveSecret).toMatch(/^[\w-]{43}$/);
      expect(new Set(login.choices).size).toBe(3);
      expect(login.choices).toContain(login.confirmNumber);
      expect(login.choices.every((n) => n >= 10 && n <= 99)).toBe(true);
    }
  });
});

describe("hashQrSecret", () => {
  it("er SHA-256 (kjent verdi for «abc», FIPS 180-2)", () => {
    expect(hashQrSecret("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("describeDevice", () => {
  it.each([
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
      "Chrome på Windows",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
      "Edge på Windows",
    ],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
      "Safari på Mac",
    ],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0", "Firefox på Linux"],
    [
      "Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
      "Chrome på Android",
    ],
    ["<script>", "Ukjent enhet"],
    [null, "Ukjent enhet"],
  ])("%s", (userAgent, expected) => {
    expect(describeDevice(userAgent)).toBe(expected);
  });
});
