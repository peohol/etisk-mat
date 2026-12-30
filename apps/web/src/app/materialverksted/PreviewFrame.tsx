"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FilmOptions } from "./engine/film";
import { filmCss } from "./film-layer";
import { ICON_INK } from "./palette";
import type { SkinState } from "./use-skin";
import styles from "./workshop.module.css";

/* Én ekte side av appen i en ramme, med materialene lagt utenpå som stil. Appens egen kode er urørt, og siden blir
   stående der den er rullet når materialene byttes. */

export interface FrameSize {
  width: number;
  height: number;
  scale: number;
}
/** Tiden React trenger på å ta over siden, så man ikke ser dagens design blinke forbi. */
const HYDRATION_MS = 300;
const POLL_MS = 150;
const PREPARE_TRIES = 60;
/** Så lenge venter vi på bildene på siden før den vises likevel. */
const PATIENCE_MS = 900;
const STYLE_ID = "materialverksted";

/** Stilen med dette navnet i rammen. Den lages første gang, og byttes ut etterpå. */
function setStyle(doc: Document, name: string, css: string): void {
  const id = `${STYLE_ID}-${name}`;
  let style = doc.getElementById(id);
  if (!style) {
    style = Object.assign(doc.createElement("style"), { id });
    doc.head.append(style);
  }
  if (style.textContent !== css) style.textContent = css;
}

/** Prøving her skal ikke endre favoritter, filtre eller lister. Alt som ville lagret noe, stoppes i rammen. */
function keepUntouched(view: Window & typeof globalThis): void {
  const read = view.fetch.bind(view);
  view.fetch = (input, init) => {
    const method = init?.method ?? (input instanceof view.Request ? input.method : "GET");
    return /^(get|head)$/i.test(method) ? read(input, init) : new Promise<Response>(() => {});
  };
  view.navigator.sendBeacon = () => true;
  view.Storage.prototype.setItem = () => {};
  view.Storage.prototype.removeItem = () => {};
}

/** Henter bildene inn i rammen før stilen byttes, så flatene aldri blinker. */
async function decoded(
  view: Window & typeof globalThis,
  urls: readonly string[],
): Promise<unknown> {
  return Promise.all(
    urls.map((url) => {
      const image = new view.Image();
      image.src = url;
      return image.decode().catch(() => undefined);
    }),
  );
}

let darkSprite: Promise<string> | null = null;
/** Ikonene er tegnet med mørkt blekk. I mørk modus byttes de med en lys kopi av samme fil. */
async function swapIcons(doc: Document, dark: boolean): Promise<void> {
  const uses = [...doc.querySelectorAll<SVGUseElement>("svg use")];
  const original = uses
    .map((use) => use.getAttribute("href") ?? "")
    .find((href) => href.includes(".svg#"));
  if (dark && original && !doc.getElementById(`${STYLE_ID}-ikoner`)) {
    darkSprite ??= fetch(original.split("#")[0]!)
      .then((reply) => reply.text())
      .then((text) =>
        text
          .replaceAll(new RegExp(ICON_INK.drawn, "gi"), ICON_INK.dark)
          .replaceAll(/id="([^"]+)"/g, 'id="mork-$1"')
          .replaceAll(/(href="|url\()#/g, "$1#mork-"),
      );
    const holder = doc.createElement("div");
    holder.id = `${STYLE_ID}-ikoner`;
    holder.setAttribute("aria-hidden", "true");
    holder.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    doc.body.append(holder);
    holder.innerHTML = (await darkSprite).replace(/^[\s\S]*?<svg/, "<svg");
  }
  for (const use of uses) {
    const href = use.getAttribute("href") ?? "";
    if (dark && href.includes(".svg#")) {
      use.dataset.original = href;
      use.setAttribute("href", `#mork-${href.split("#")[1]}`);
    } else if (!dark && use.dataset.original) {
      use.setAttribute("href", use.dataset.original);
      delete use.dataset.original;
    }
  }
}

export function PreviewFrame({
  title,
  path,
  prepare,
  visit,
  state: { ready: skinReady, skin },
  film,
  dark,
  density,
  size,
  onKey,
  onScroll,
  onUse,
  onNavigate,
  register,
}: {
  title: string;
  path: string;
  prepare: ((doc: Document) => boolean) | undefined;
  /** Øker når en side velges på nytt, så rammen går dit selv om adressen er den samme. */
  visit: number;
  state: SkinState;
  film: FilmOptions | null;
  dark: boolean;
  density: number;
  size: FrameSize;
  onKey: (event: KeyboardEvent) => void;
  onScroll: (view: Window) => void;
  /** Brukeren ruller eller trykker i denne rammen. */
  onUse: () => void;
  /** Brukeren har trykket på en lenke inne i appen. */
  onNavigate: (path: string) => void;
  register: (view: Window | null) => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [doc, setDoc] = useState<Document | null>(null);
  const [shown, setShown] = useState<Document | null>(null);
  const goingTo = useRef(path);
  const job = useRef({ prepare, tries: PREPARE_TRIES });
  const latest = useRef({ onKey, onScroll, onUse, onNavigate, register });
  latest.current = { onKey, onScroll, onUse, onNavigate, register };
  /** Om ikonene skal være lyse. */
  const swap = useRef(false);

  // Går til siden som er valgt.
  useEffect(() => {
    const view = ref.current?.contentWindow;
    if (!view) return;
    job.current = { prepare, tries: PREPARE_TRIES };
    if (
      view.location.href === "about:blank" ||
      view.location.pathname + view.location.search !== path
    ) {
      setShown(null);
      goingTo.current = path;
      view.location.replace(path);
    }
  }, [path, prepare, visit]);

  useEffect(() => () => latest.current.register(null), []);

  const drawFilm = useRef<() => void>(() => {});
  const attached = useRef<Document | null>(null);
  /** Siden der React har tatt over. Før det får ikke ikonene endres. */
  const settled = useRef<Document | null>(null);
  /** Tar imot en ny side så snart den kan leses, uten å vente på bildene. */
  const attach = useCallback(() => {
    const view = ref.current?.contentWindow as (Window & typeof globalThis) | null | undefined;
    if (!view?.document.body || view.location.href === "about:blank") return;
    if (view.document === attached.current || view.document.readyState === "loading") return;
    attached.current = view.document;
    keepUntouched(view);
    latest.current.register(view);
    const listen = { passive: true, capture: true };
    for (const type of ["pointerdown", "wheel", "touchstart", "keydown"]) {
      view.addEventListener(type, () => latest.current.onUse(), listen);
    }
    view.addEventListener("scroll", () => latest.current.onScroll(view), listen);
    view.addEventListener("keydown", (event) => latest.current.onKey(event));
    // Nye deler av siden kan ha nye ikoner og nye tegninger.
    let queued = 0;
    new view.MutationObserver(() => {
      if (queued) return;
      queued = view.requestAnimationFrame(() => {
        queued = 0;
        if (settled.current === view.document) void swapIcons(view.document, swap.current);
        drawFilm.current();
      });
    }).observe(view.document.body, { childList: true, subtree: true });
    setDoc(view.document);
  }, []);

  // Legger på stilen, og viser siden når den er på plass.
  useEffect(() => {
    const view = doc?.defaultView;
    if (!doc || !view || !skinReady) return;
    let stopped = false;
    void (async () => {
      await decoded(view, skin?.urls ?? []);
      if (stopped) return;
      setStyle(doc, "flater", skin?.css ?? "");
      swap.current = dark && skin !== null;
      if (settled.current === doc) {
        void swapIcons(doc, swap.current);
        return;
      }
      const loaded =
        doc.readyState === "complete"
          ? null
          : new Promise((resolve) => {
              view.addEventListener("load", resolve, { once: true });
              window.setTimeout(resolve, PATIENCE_MS);
            });
      await loaded;
      window.setTimeout(() => {
        settled.current = doc;
        void swapIcons(doc, swap.current);
        setShown(doc);
      }, HYDRATION_MS);
    })();
    return () => {
      stopped = true;
    };
  }, [doc, skin, skinReady, dark]);

  // Kornet lages for tegningene som finnes på siden akkurat nå, i størrelsen de har.
  const filmKey = JSON.stringify(film);
  useEffect(() => {
    if (!doc) return;
    const options = JSON.parse(filmKey) as FilmOptions | null;
    let round = 0;
    drawFilm.current = () => {
      round += 1;
      const own = round;
      void (options ? filmCss(doc, density, options) : Promise.resolve(""))
        .catch(() => "")
        .then((rules) => {
          if (own === round) setStyle(doc, "korn", rules);
        });
    };
    drawFilm.current();
    return () => {
      round += 1;
      drawFilm.current = () => {};
    };
  }, [doc, filmKey, density, size.width, shown]);

  // Følger med på hvor i appen man er, og gjør det siden trenger når den er klar.
  useEffect(() => {
    const timer = window.setInterval(() => {
      attach();
      const view = ref.current?.contentWindow;
      if (!view || view.document !== doc || view.document.readyState !== "complete") return;
      const now = view.location.pathname + view.location.search;
      if (now !== goingTo.current) {
        goingTo.current = now;
        job.current.tries = 0;
        latest.current.onNavigate(now);
      }
      const { prepare: run } = job.current;
      if (!run || job.current.tries <= 0) return;
      job.current.tries = run(view.document) ? 0 : job.current.tries - 1;
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [doc, attach]);

  const isShown = shown !== null && shown === doc;
  return (
    <div
      className={styles.device}
      style={{ width: size.width * size.scale, height: size.height * size.scale }}
    >
      <iframe
        ref={ref}
        title={title}
        data-ready={isShown}
        onLoad={attach}
        style={{
          width: size.width,
          height: size.height,
          transform: size.scale === 1 ? undefined : `scale(${size.scale})`,
        }}
      />
      {isShown ? null : (
        <p className={styles.loading} role="status">
          Henter siden …
        </p>
      )}
    </div>
  );
}
