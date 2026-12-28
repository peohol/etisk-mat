import { FRAME_BOOT } from "./frame-boot";
import { toDocument, type GroupId, type LayoutConfig } from "./settings";

/* Styrer layouten og rulleposisjonen i én side av appen, vist i en ramme. */

const STYLE_ID = "layoutverksted-verdier";
const PREFIX = "data-lx";

/** Et element, og hvor høyt på skjermen det står. */
interface Anchor {
  element: Element;
  top: number;
}

/** Hvor på skjermen vi leter etter et feste, i andel av bredden og høyden. */
const ANCHOR_COLUMNS = [0.25, 0.5, 0.75];
const ANCHOR_LINES = [0.28, 0.34, 0.4, 0.46];
const FIXED_PARTS = ".emd-topbar, .em-mtopbar, .em-tabbar, .lx-jump, .lx-actions";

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

/** Finner det minste elementet litt over midten av skjermen. Et lite element flytter seg mindre når layouten endres. */
function findAnchor(doc: Document): Anchor | null {
  const { innerWidth, innerHeight } = doc.defaultView ?? { innerWidth: 0, innerHeight: 0 };
  let best: Anchor | null = null;
  let bestHeight = Infinity;
  for (const y of ANCHOR_LINES) {
    for (const x of ANCHOR_COLUMNS) {
      const element = doc.elementFromPoint(innerWidth * x, innerHeight * y);
      if (!element || element === doc.body || element === doc.documentElement) continue;
      if (element.closest(FIXED_PARTS)) continue;
      const { top, height } = element.getBoundingClientRect();
      if (height < bestHeight) {
        best = { element, top };
        bestHeight = height;
      }
    }
  }
  return best;
}

/** Festet kan være skjult i den andre layouten. Da brukes det nærmeste synlige elementet rundt det. */
function visible(element: Element): Element | null {
  let node: Element | null = element;
  while (node && node.getClientRects().length === 0) node = node.parentElement;
  return node && node !== node.ownerDocument.body ? node : null;
}

function restoreAnchor({ element, top }: Anchor): void {
  const target = element.isConnected ? visible(element) : null;
  if (!target) return;
  const moved = target.getBoundingClientRect().top - top;
  if (Math.abs(moved) >= 1) scrollerOf(target).scrollBy({ top: moved, behavior: "instant" });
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

/** Følger veien så langt den finnes. Noen få deler vises bare i enkelte layouter. */
function followPath(doc: Document, path: readonly number[]): Element {
  let node: Element = doc.body;
  for (const index of path) {
    const next = node.children[index];
    if (!next) break;
    node = next;
  }
  return node;
}

/** Legger layouten på dokumentet. Uten innstillinger blir siden nøyaktig som i dag. */
export function writeLayout(doc: Document, config: LayoutConfig): void {
  const { attributes, variables } = toDocument(config);
  const root = doc.documentElement;
  for (const { name } of [...root.attributes]) {
    if (name.startsWith(PREFIX) && !(name in attributes) && name !== "data-lx-shrunk") {
      root.removeAttribute(name);
    }
  }
  for (const [name, value] of Object.entries(attributes)) root.setAttribute(name, value);

  let style = doc.getElementById(STYLE_ID);
  if (!style) {
    style = doc.createElement("style");
    style.id = STYLE_ID;
    doc.head.append(style);
  }
  // Verdiene ligger på `body`, der paletten er definert, så fargene kan peke på den.
  style.textContent = `body{${Object.entries(variables)
    .map(([name, value]) => `${name}:${value}`)
    .join(";")}}`;
}

/** Sidene i rammene spør verkstedet om layout før de tegnes, så man aldri ser dagens design blinke forbi. */
const waiting = new Set<{ view: () => Window | null; config: () => LayoutConfig }>();

export function registerFrame(frame: { view: () => Window | null; config: () => LayoutConfig }) {
  waiting.add(frame);
  (window as unknown as Record<string, unknown>)[FRAME_BOOT] = (view: Window) => {
    for (const { view: own, config } of waiting) {
      if (own() === view) writeLayout(view.document, config());
    }
  };
  return () => {
    waiting.delete(frame);
  };
}

/** Delene av siden en gruppe med innstillinger gjelder for. De som ikke står her, gjelder hele siden. */
const PARTS: Partial<Record<GroupId, string>> = {
  nav: ".emd-topbar, .em-mtopbar, .em-tabbar",
  home: ".lx-lead, .lx-cover, .lx-why, .lx-top",
  card: ".lx-card",
  filter: ".lx-filter, .lx-searchrow",
  recipe: ".lx-hero",
  ingredients: ".lx-ingredients",
  steps: '.lx-group[data-part="method"]',
  heading: ".lx-sechead",
  facts: ".em-nutri, .lx-scores",
  catalog: ".lx-catalog",
  cook: ".emd-cook__stepcard",
  lists: ".lx-list, .lx-today, .emd-week, .lx-pantry",
  controls: ".em-btn, .em-chip, .em-filterchip",
};

export class FrameLayout {
  private readonly marker: HTMLStyleElement;
  private markerTimer: number | undefined;
  /** Stedet vi sist holdt fast i, så man kommer tilbake dit når man blar mellom layoutene. */
  private held: { anchor: Anchor; scrollTop: number } | null = null;

  constructor(readonly doc: Document) {
    this.marker = doc.createElement("style");
    doc.head.append(this.marker);
  }

  /** Bytter layout, og holder det man ser på, på samme sted på skjermen. */
  apply(config: LayoutConfig): void {
    const anchor = this.anchor();
    writeLayout(this.doc, config);
    this.held = null;
    if (!anchor) return;
    this.hold(anchor);
    // Noen deler tegnes på nytt av React like etterpå.
    this.doc.defaultView?.requestAnimationFrame(() => this.hold(anchor));
  }

  private anchor(): Anchor | null {
    if (
      this.held?.anchor.element.isConnected &&
      this.held.scrollTop === scrollerOf(this.held.anchor.element).scrollTop
    ) {
      return this.held.anchor;
    }
    const found = findAnchor(this.doc);
    // Øverst på siden skal man fortsatt være øverst.
    return found && scrollerOf(found.element).scrollTop > 0 ? found : null;
  }

  private hold(anchor: Anchor): void {
    restoreAnchor(anchor);
    this.held = { anchor, scrollTop: scrollerOf(anchor.element).scrollTop };
  }

  /** Nettleseren tegner uskarp bakgrunn speilvendt når rammen er skalert, så da vises den uten uskarphet. */
  setShrunk(shrunk: boolean): void {
    this.doc.documentElement.toggleAttribute("data-lx-shrunk", shrunk);
  }

  highlight(group: GroupId): void {
    const parts = PARTS[group];
    if (!parts) return;
    window.clearTimeout(this.markerTimer);
    this.marker.textContent = `:is(${parts}){outline:3px solid #ebc36b!important;outline-offset:3px}`;
    this.markerTimer = window.setTimeout(() => {
      this.marker.textContent = "";
    }, 1400);
  }

  /** Ruller denne rammen til samme sted i samme side. */
  scrollLike(source: Document): void {
    const scroller = source.scrollingElement;
    if (scroller && scroller.scrollTop < 8) {
      this.doc.defaultView?.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    const anchor = findAnchor(source);
    if (!anchor) return;
    restoreAnchor({ element: followPath(this.doc, pathTo(anchor.element)), top: anchor.top });
  }
}
