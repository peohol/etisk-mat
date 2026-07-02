import { afterEach, describe, expect, it } from "vitest";
import { resolveSiteUrl } from "./site-url";

const ENV_KEYS = ["SITE_URL", "VERCEL_PROJECT_PRODUCTION_URL", "VERCEL_URL"] as const;

function clearEnv() {
  for (const key of ENV_KEYS) delete process.env[key];
}

describe("resolveSiteUrl", () => {
  afterEach(clearEnv);

  it("bruker SITE_URL når den er satt, og trimmer etterfølgende skråstrek", () => {
    process.env.SITE_URL = "https://www.etiskmat.no/";
    expect(resolveSiteUrl()).toBe("https://www.etiskmat.no");
  });

  it("prioriterer SITE_URL over Vercel-domenene", () => {
    process.env.SITE_URL = "https://www.etiskmat.no";
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "etisk-mat-web.vercel.app";
    expect(resolveSiteUrl()).toBe("https://www.etiskmat.no");
  });

  it("faller tilbake til VERCEL_PROJECT_PRODUCTION_URL med https", () => {
    clearEnv();
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "etisk-mat-web.vercel.app";
    expect(resolveSiteUrl()).toBe("https://etisk-mat-web.vercel.app");
  });

  it("faller tilbake til VERCEL_URL når produksjonsdomenet mangler", () => {
    clearEnv();
    process.env.VERCEL_URL = "etisk-mat-web-abc123.vercel.app";
    expect(resolveSiteUrl()).toBe("https://etisk-mat-web-abc123.vercel.app");
  });

  it("faller tilbake til localhost uten Vercel-miljø", () => {
    clearEnv();
    expect(resolveSiteUrl()).toBe("http://localhost:3000");
  });
});
