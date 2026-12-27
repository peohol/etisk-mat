import type { GroupId, TypeConfig } from "./config";
import { PRESETS, isSameConfig } from "./config";
import { FONTS, fontFaceCss } from "./fonts";
import { configCss, highlightCss, rewriteStylesheets } from "./type-css";

/* Styrer typografien og rulleposisjonen i én side av appen, vist i en ramme. */

const isToday = (config: TypeConfig) => isSameConfig(config, PRESETS.today.config);

/** Et element, og hvor høyt på skjermen det står. */
interface Anchor {
  element: Element;
  top: number;
}

/** Hvor på skjermen vi leter etter et feste, i andel av bredden og høyden. */
const ANCHOR_COLUMNS = [0.3, 0.5, 0.7];
const ANCHOR_LINES = [0.3, 0.34, 0.38, 0.42];

function scrollerOf(element: Element): Element {
  const doc = element.ownerDocument;
  for (let node = element.parentElement; node && node !== doc.body; node = node.parentElement) {
    if (
      node.scrollHeight > node.clientHeight + 1 &&
      /auto|scroll/.test(getComputedStyle(node).overflowY)
    ) {
      return node;
    }
  }
  return doc.scrollingElement ?? doc.documentElement;
}

/** Finner det minste elementet litt over midten av skjermen. Et lite element flytter seg mindre når teksten endres. */
function findAnchor(doc: Document): Anchor | null {
  const { innerWidth, innerHeight } = doc.defaultView ?? { innerWidth: 0, innerHeight: 0 };
  let best: Anchor | null = null;
  let bestHeight = Infinity;
  for (const y of ANCHOR_LINES) {
    for (const x of ANCHOR_COLUMNS) {
      const element = doc.elementFromPoint(innerWidth * x, innerHeight * y);
      if (!element || element === doc.body || element === doc.documentElement) continue;
      if (element.closest(".emd-topbar")) continue;
      const { top, height } = element.getBoundingClientRect();
      if (height < bestHeight) {
        best = { element, top };
        bestHeight = height;
      }
    }
  }
  return best;
}

function restoreAnchor({ element, top }: Anchor): void {
  if (!element.isConnected) return;
  const moved = element.getBoundingClientRect().top - top;
  if (Math.abs(moved) >= 1) scrollerOf(element).scrollBy({ top: moved, behavior: "instant" });
}

/** Veien fra `body` til elementet, så samme sted kan finnes i en annen ramme med samme side. */
function pathTo(element: Element): number[] {
  const path: number[] = [];
  for (
    let node = element;
    node.parentElement && node.tagName !== "BODY";
    node = node.parentElement
  ) {
    path.unshift([...node.parentElement.children].indexOf(node));
  }
  return path;
}

function followPath(doc: Document, path: readonly number[]): Element | null {
  let node: Element = doc.body;
  for (const index of path) {
    const next = node.children[index];
    if (!next) return null;
    node = next;
  }
  return node;
}

export class FrameTypography {
  private readonly rules: HTMLStyleElement;
  private readonly values: HTMLStyleElement;
  private readonly marker: HTMLStyleElement;
  private readonly shrunk: HTMLStyleElement;
  private markerTimer: number | undefined;
  private rewrittenSheets = -1;
  private current: TypeConfig | null = null;

  constructor(readonly doc: Document) {
    const addStyle = (css = "") => {
      const style = doc.createElement("style");
      style.setAttribute("data-typografi", "");
      style.textContent = css;
      doc.head.append(style);
      return style;
    };
    addStyle(fontFaceCss());
    this.rules = addStyle();
    this.values = addStyle();
    this.marker = addStyle();
    this.shrunk = addStyle("*, ::backdrop { backdrop-filter: none !important; }");
    this.setShrunk(false);
  }

  /** Bytter typografi når skriftene er klare, og holder teksten man ser på, på samme sted. */
  async apply(config: TypeConfig): Promise<void> {
    this.current = config;
    await this.loadFonts(config);
    if (this.current !== config) return;
    const found = findAnchor(this.doc);
    // Øverst på siden skal man fortsatt være øverst.
    const anchor = found && scrollerOf(found.element).scrollTop > 0 ? found : null;
    if (isToday(config)) {
      this.rules.media = this.values.media = "not all";
    } else {
      this.refreshRules();
      this.values.textContent = configCss(config);
      this.rules.media = this.values.media = "all";
    }
    if (anchor) restoreAnchor(anchor);
  }

  /** Nye sider i appen kan ta med seg nye stilark. */
  refreshRules(): void {
    const sheets = this.doc.styleSheets.length;
    if (sheets === this.rewrittenSheets) return;
    this.rewrittenSheets = sheets;
    this.rules.textContent = rewriteStylesheets(this.doc);
  }

  /** Nettleseren tegner uskarp bakgrunn speilvendt når rammen er skalert, så da vises den uten uskarphet. */
  setShrunk(shrunk: boolean): void {
    this.shrunk.media = shrunk ? "all" : "not all";
  }

  highlight(group: GroupId): void {
    window.clearTimeout(this.markerTimer);
    this.marker.textContent = highlightCss(group);
    this.markerTimer = window.setTimeout(() => {
      this.marker.textContent = "";
    }, 1400);
  }

  private async loadFonts({ groups, tech }: TypeConfig): Promise<void> {
    const fonts = new Set([...Object.values(groups).map(({ font }) => font), tech.font]);
    await Promise.allSettled(
      // Noen skrifter har én fil per tykkelse. For de andre er dette samme fil fire ganger, og den hentes én gang.
      [...fonts].flatMap((font) =>
        [400, 500, 600, 700].map((weight) =>
          this.doc.fonts.load(`${weight} 16px "${FONTS[font].family}"`),
        ),
      ),
    );
  }

  /** Ruller den andre rammen til samme sted i samme side. */
  scrollLike(source: Document): void {
    const anchor = findAnchor(source);
    if (!anchor) return;
    const element = followPath(this.doc, pathTo(anchor.element));
    if (element) restoreAnchor({ element, top: anchor.top });
  }
}
