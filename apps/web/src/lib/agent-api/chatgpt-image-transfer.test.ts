import { createHash } from "node:crypto";
import sharp from "sharp";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { checkDownloadUrl, createChatGptImageTransferPort } =
  await import("./chatgpt-image-transfer");

const URL_OK = "https://files.oaiusercontent.com/file-1?sig=hemmelig";
const files: Record<"png" | "jpeg" | "webp", Buffer> = {} as never;

beforeAll(async () => {
  const image = () =>
    sharp({ create: { width: 1536, height: 1024, channels: 3, background: "#7a9" } });
  files.png = await image().png().toBuffer();
  files.jpeg = await image().jpeg().toBuffer();
  files.webp = await image().webp().toBuffer();
});

/** Svarer med ett svar per kall og husker hvilke adresser som faktisk ble hentet. */
function portWith(responses: Array<() => Response>, limits = {}) {
  const fetched: string[] = [];
  const fetchFile = (async (url: URL) => {
    fetched.push(String(url));
    return responses[fetched.length - 1]!();
  }) as unknown as typeof fetch;
  return { port: createChatGptImageTransferPort(fetchFile, limits), fetched };
}
const body =
  (bytes: Buffer, headers = {}) =>
  () =>
    new Response(new Uint8Array(bytes), { headers });
const redirect = (location: string) => () =>
  new Response(null, { status: 302, headers: { location } });

describe("mottak av bildefil fra ChatGPT", () => {
  it.each(["png", "jpeg", "webp"] as const)(
    "%s: format, mål, størrelse og kontrollsum av de mottatte bytene",
    async (format) => {
      const bytes = files[format];
      // Oppgitt filtype er bevisst feil: bare innholdet teller.
      const { port } = portWith([body(bytes, { "content-type": "text/plain" })]);
      expect(await port.receive(URL_OK)).toEqual({
        ok: true,
        host: "files.oaiusercontent.com",
        image: {
          mimeType: `image/${format}`,
          width: 1536,
          height: 1024,
          sizeBytes: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
        },
      });
    },
  );

  it("avviser innhold som ikke er et helt bilde, uansett oppgitt type", async () => {
    const png = { "content-type": "image/png" };
    const broken = [
      Buffer.from("<html>ikke et bilde</html>"),
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      files.png.subarray(0, 20),
      files.png.subarray(0, Math.floor(files.png.length / 2)),
      files.jpeg.subarray(0, Math.floor(files.jpeg.length / 2)),
      Buffer.alloc(0),
    ];
    for (const bytes of broken) {
      const { port } = portWith([body(bytes, png)]);
      expect(await port.receive(URL_OK)).toMatchObject({ ok: false, code: "not_an_image" });
    }
  });

  it("stopper for store filer, både når størrelsen er oppgitt og når den ikke er det", async () => {
    const limits = { maxBytes: 100 };
    const declared = portWith([body(files.png, { "content-length": "5000" })], limits);
    expect(await declared.port.receive(URL_OK)).toMatchObject({
      ok: false,
      code: "file_too_large",
    });
    const undeclared = portWith([body(files.png)], limits);
    expect(await undeclared.port.receive(URL_OK)).toMatchObject({ code: "file_too_large" });
    const pixels = portWith([body(files.png)], { maxPixels: 1000 });
    expect(await pixels.port.receive(URL_OK)).toMatchObject({ code: "image_too_large" });
  });

  it.each([
    [403, "file_unavailable"],
    [404, "file_unavailable"],
    [410, "file_unavailable"],
    [500, "download_failed"],
  ])("HTTP %i gir %s", async (status, code) => {
    const { port } = portWith([() => new Response("nei", { status })]);
    expect(await port.receive(URL_OK)).toEqual({
      ok: false,
      code,
      details: { host: "files.oaiusercontent.com", httpStatus: status },
    });
  });

  it("gir opp ved tidsavbrudd, uten å gjengi adressen", async () => {
    const hanging = ((_url: URL, init: RequestInit) =>
      new Promise((_resolve, fail) =>
        init.signal!.addEventListener("abort", () => fail(new Error(URL_OK))),
      )) as unknown as typeof fetch;
    const outcome = await createChatGptImageTransferPort(hanging, { timeoutMs: 20 }).receive(
      URL_OK,
    );
    expect(outcome).toMatchObject({ ok: false, code: "download_timeout" });
    expect(JSON.stringify(outcome)).not.toContain("hemmelig");
  });

  it.each([
    ["chat_upload", "invalid_file_reference"],
    ["/mnt/data/brokkoli.png", "invalid_file_reference"],
    ["http://files.oaiusercontent.com/x", "invalid_file_reference"],
    ["file:///etc/passwd", "invalid_file_reference"],
    ["data:image/png;base64,AAAA", "invalid_file_reference"],
    ["https://example.com/x.png", "host_not_allowed"],
    ["https://127.0.0.1/x", "host_not_allowed"],
    ["https://169.254.169.254/latest/meta-data", "host_not_allowed"],
    ["https://[::1]/x", "host_not_allowed"],
    ["https://oaiusercontent.com.example.com/x", "host_not_allowed"],
    ["https://ondoaiusercontent.com/x", "host_not_allowed"],
    ["https://chatgpt.com.example.com/x", "host_not_allowed"],
    ["https://chatgpt.com@example.com/x", "host_not_allowed"],
    ["https://bruker:pass@chatgpt.com/x", "host_not_allowed"],
    ["https://files.oaiusercontent.com:8443/x", "host_not_allowed"],
  ])("henter aldri fra %s", async (url, code) => {
    const { port, fetched } = portWith([]);
    expect(await port.receive(url)).toMatchObject({ ok: false, code });
    expect(fetched).toEqual([]);
  });

  it("godtar OpenAIs filverter, også regionale", () => {
    for (const host of ["chatgpt.com", "sdmntprcentralus.oaiusercontent.com"]) {
      expect(checkDownloadUrl(`https://${host}/x`)).toBeInstanceOf(URL);
    }
  });

  it("følger omdirigering til godkjent vert, men aldri ut av lista og aldri i ring", async () => {
    const good = portWith([redirect("https://a.oaiusercontent.com/y"), body(files.png)]);
    expect(await good.port.receive("https://chatgpt.com/x")).toMatchObject({
      ok: true,
      host: "a.oaiusercontent.com",
    });
    const out = portWith([redirect("http://169.254.169.254/"), body(files.png)]);
    expect(await out.port.receive(URL_OK)).toMatchObject({ ok: false });
    expect(out.fetched).toHaveLength(1);
    const loop = portWith(Array.from({ length: 9 }, () => redirect("/igjen")));
    expect(await loop.port.receive(URL_OK)).toMatchObject({ code: "download_failed" });
    expect(loop.fetched).toHaveLength(4);
  });
});
