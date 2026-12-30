import type { MotifId } from "./drawings";

/* Rolige bevegelser som spilles én gang når noe skjer. Uten dem er tegningen den samme, bare i ro. */

interface Move {
  /** Laget som beveger seg. */
  part: string;
  /** Punktet det dreier rundt, i andeler av bredden og høyden. */
  around?: readonly [number, number];
  ms: number;
  delay?: number;
  easing?: string;
  frames: Keyframe[];
}
const settle = "cubic-bezier(.3,.7,.3,1)";
const swing = (...degrees: number[]): Keyframe[] =>
  degrees.map((angle) => ({ transform: `rotate(${angle}deg)`, easing: "ease-in-out" }));

const MOVES: Partial<Record<MotifId, readonly Move[]>> = {
  // Nettet er nettopp hengt opp, og kvitteringen daler ned.
  bagEmpty: [
    { part: "bag", around: [0.5, 0], ms: 2200, frames: swing(3.5, -2.4, 1.5, -0.8, 0) },
    {
      part: "receipt",
      around: [0.5, 0],
      ms: 1500,
      frames: [
        { transform: "translate(4px,-16px) rotate(6deg)", opacity: 0, easing: "ease-out" },
        { transform: "translate(-3px,-7px) rotate(-4deg)", opacity: 1, easing: "ease-in-out" },
        { transform: "none", opacity: 1 },
      ],
    },
  ],
  // Bokmerket glir på plass.
  book: [
    {
      part: "bookmark",
      around: [0.1, 0.5],
      ms: 1000,
      easing: settle,
      frames: [
        { transform: "translate(6px,-24px) rotate(-9deg)", opacity: 0 },
        { opacity: 1, offset: 0.35 },
        { transform: "translate(0,1px) rotate(1.4deg)", offset: 0.75 },
        { transform: "none", opacity: 1 },
      ],
    },
  ],
  // Lupa leter litt før den finner smulen.
  noResults: [
    {
      part: "lens",
      ms: 2400,
      frames: [
        { transform: "translate(18px,8px)", easing: "ease-in-out" },
        { transform: "translate(-10px,5px)", easing: "ease-in-out" },
        { transform: "translate(5px,-3px)", easing: "ease-in-out" },
        { transform: "none" },
      ],
    },
  ],
  // Tallerkenen settes på bordet.
  calendar: [
    {
      part: "plate",
      around: [0.5, 1],
      ms: 700,
      easing: settle,
      frames: [
        { transform: "translateY(-14px) rotate(-3deg)", opacity: 0 },
        { transform: "translateY(0) rotate(1deg)", opacity: 1, offset: 0.6 },
        { transform: "none", opacity: 1 },
      ],
    },
  ],
  // Gulroten ruller bittelitt når døra er åpnet.
  fridge: [{ part: "carrot", around: [0.5, 1], ms: 1300, frames: swing(4, -2, 1, 0) }],
  // Lokket løftes, og dampen stiger og blir borte før den kommer tilbake for å bli.
  pot: [
    {
      part: "steam",
      ms: 3600,
      frames: [
        { transform: "translateY(16px)", opacity: 0, easing: "ease-out" },
        { transform: "translateY(0)", opacity: 1, offset: 0.35, easing: "linear" },
        { transform: "translateY(-12px)", opacity: 0, offset: 0.6, easing: "step-end" },
        { transform: "translateY(12px)", opacity: 0, offset: 0.62, easing: "ease-out" },
        { transform: "none", opacity: 1 },
      ],
    },
    { part: "lid", around: [0.9, 0.9], ms: 1500, frames: swing(-3, 2, -0.8, 0) },
  ],
  // Den fulle posen settes ned.
  bagFull: [
    {
      part: "bag",
      around: [0.5, 1],
      ms: 800,
      easing: settle,
      frames: [
        { transform: "translateY(-9px)" },
        { transform: "translateY(0) scale(1.025,.965)", offset: 0.5 },
        { transform: "scale(.992,1.012)", offset: 0.75 },
        { transform: "none" },
      ],
    },
  ],
  // Plommen dirrer, og skallet gynger.
  brokenEgg: [
    {
      part: "yolk",
      around: [0.5, 1],
      ms: 1100,
      easing: "ease-out",
      frames: [
        { transform: "scale(1.09,.9)" },
        { transform: "scale(.95,1.06)", offset: 0.3 },
        { transform: "scale(1.03,.97)", offset: 0.6 },
        { transform: "none" },
      ],
    },
    { part: "shell", around: [0.5, 1], ms: 1600, frames: swing(5, -3.5, 1.8, -0.8, 0) },
  ],
  // Støpselet har nettopp sluppet.
  unplugged: [{ part: "plug", around: [0, 0.5], ms: 1200, frames: swing(-7, 4, -2, 0) }],
};
export const canMove = (motif: MotifId) => motif in MOVES;

export const prefersStill = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Spiller bevegelsen én gang. Gjør ingenting når enheten er stilt inn på mindre bevegelse. */
export function play(svg: SVGSVGElement, motif: MotifId): void {
  const view = svg.ownerDocument.defaultView;
  if (!view || view.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const { part, around = [0.5, 0.5], ms, delay = 0, easing, frames } of MOVES[motif] ?? []) {
    for (const element of svg.querySelectorAll<SVGGElement>(`[data-part="${part}"]`)) {
      for (const running of element.getAnimations()) running.cancel();
      const { x, y, width, height } = element.getBBox();
      element.style.transformOrigin = `${x + width * around[0]}px ${y + height * around[1]}px`;
      element.animate(frames, { duration: ms, delay, easing, fill: "backwards" });
    }
  }
}
