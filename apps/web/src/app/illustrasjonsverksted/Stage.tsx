"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { isWide, ratioOf } from "./drawings";
import { FRAME_EVENT, readState, type FrameState } from "./frame-link";
import { Illustration } from "./Illustration";
import { presetSetup } from "./presets";
import { resolveSpot, type Spot } from "./settings";
import { SITUATIONS, type SituationId } from "./situations";
import styles from "./spot.module.css";

/* Viser den ekte siden, og setter illustrasjonen inn på riktig sted. «Som i dag» rører ikke siden. */

const STANDALONE: FrameState = { setup: presetSetup("mine"), replay: 0 };
const subscribe = (onChange: () => void) => {
  window.addEventListener(FRAME_EVENT, onChange);
  return () => window.removeEventListener(FRAME_EVENT, onChange);
};
const useFrameState = () =>
  useSyncExternalStore(
    subscribe,
    () => readState() ?? STANDALONE,
    () => null,
  );

/** Det som kan trykkes på i eksemplene. Resten ville gått til en annen side eller lagret noe på kontoen. */
const LIVE = "summary, .em-notes__toggle, .em-search button, [data-proves] label";
const NOTICE_MS = 2600;
/** Så mye av høyden som er fri over menyen nederst, og plassen toppen av appen tar. */
const VISIBLE_SHARE = 0.75;
const TOP_BAR = 64;

/** Noen steder ligger langt nede, eller havner utenfor når panelet åpnes. Da rulles det dit. */
function reveal(id: SituationId): void {
  const target =
    document.querySelector(`.${styles.host} svg`) ??
    document.querySelector(SITUATIONS[id].anchor.selector);
  if (!target) return;
  const { top, bottom } = target.getBoundingClientRect();
  if (top < TOP_BAR || bottom > window.innerHeight * VISIBLE_SHARE) {
    target.scrollIntoView({ block: "center", behavior: "instant" });
  }
}

/** Stopper trykk som ville lagret noe eller forlatt eksemplet. */
function useSandbox(): boolean {
  const [stopped, setStopped] = useState(0);
  useEffect(() => {
    const stop = (event: Event) => {
      const target = event.target as Element | null;
      if (event.type === "click") {
        const control = target?.closest?.("a, button, label, input[type=checkbox]");
        if (!control || target?.closest(LIVE)) return;
      }
      event.preventDefault();
      event.stopPropagation();
      setStopped((count) => count + 1);
    };
    document.addEventListener("click", stop, true);
    document.addEventListener("submit", stop, true);
    return () => {
      document.removeEventListener("click", stop, true);
      document.removeEventListener("submit", stop, true);
    };
  }, []);
  useEffect(() => {
    if (stopped === 0) return;
    const timer = window.setTimeout(() => setStopped(0), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [stopped]);
  return stopped > 0;
}

/** Holder et tomt element på riktig sted på siden, også når React tegner siden på nytt. */
function useHost(id: SituationId, { show, motif }: Pick<Spot, "show" | "motif">) {
  const { anchor, copy } = SITUATIONS[id];
  const wide = isWide(motif);
  const where = !copy && wide ? "after" : anchor.where;
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (show === "today") return;
    const element = document.createElement("div");
    element.className = styles.host ?? "";
    let covered: HTMLElement | null = null;
    const uncover = () => covered?.style.removeProperty("display");
    const attach = () => {
      const target = document.querySelector<HTMLElement>(anchor.selector);
      if (!target) {
        element.remove();
        covered = null;
        return;
      }
      if (where === "replace" && covered !== target) {
        uncover();
        covered = target;
        target.style.display = "none";
      }
      const place = {
        replace: "afterend",
        after: "afterend",
        before: "beforebegin",
        inside: "afterbegin",
      } as const;
      const inPlace = {
        replace: target.nextSibling === element,
        after: target.nextSibling === element,
        before: target.previousSibling === element,
        inside: target.firstChild === element,
      }[where];
      if (!inPlace) target.insertAdjacentElement(place[where], element);
    };
    attach();
    setHost(element);
    const observer = new MutationObserver(attach);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      uncover();
      element.remove();
      setHost(null);
    };
  }, [show, anchor.selector, where]);
  return host;
}

function Message({ id, spot, replay }: { id: SituationId; spot: Spot; replay: number }) {
  const { copy } = SITUATIONS[id];
  const wide = isWide(spot.motif);
  const vars = {
    "--size": `${Math.round((spot.size * spot.scale) / 100)}px`,
    "--ratio": ratioOf(spot.motif),
    "--shift-x": `${spot.x}px`,
    "--shift-y": `${spot.y}px`,
    "--gap-title": `${spot.gapTitle}px`,
    "--gap-text": `${spot.gapText}px`,
  } as CSSProperties;
  const picture = (className: string | undefined, css?: CSSProperties) =>
    spot.show === "drawing" ? (
      <Illustration
        motif={spot.motif}
        style={spot}
        moving={spot.motion === "on"}
        replay={replay}
        className={className}
        css={css}
      />
    ) : null;
  if (!copy) return picture(wide ? styles.band : styles.vignette, vars);
  const Heading = copy.page ? "h1" : "h3";
  return (
    <div
      className={styles.spot}
      data-place={spot.place}
      data-align={spot.align}
      data-page={copy.page}
      data-roomy={!copy.page && spot.place === "above"}
      role={id === "feil" ? "alert" : undefined}
      style={vars}
    >
      {picture(styles.picture)}
      <div className={styles.copy}>
        <Heading className={`em-display ${styles.title}`}>{copy.title}</Heading>
        {copy.text ? <p className={`em-muted ${styles.text}`}>{copy.text}</p> : null}
        {copy.action ? (
          <button type="button" className={`em-btn em-btn--primary ${styles.action}`}>
            {copy.action}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function Stage({
  id,
  children,
  active = true,
}: {
  id: SituationId;
  children: ReactNode;
  /** Om situasjonen har oppstått, for eksempel at alle varene er krysset av. */
  active?: boolean;
}) {
  const state = useFrameState();
  const stopped = useSandbox();
  // Søkefeltet ber om fokus når siden åpnes. I en ramme ville det tatt tastaturet fra verkstedet.
  useEffect(() => {
    if (window.parent !== window) (document.activeElement as HTMLElement | null)?.blur?.();
  }, []);
  useEffect(() => {
    const show = () => reveal(id);
    show();
    window.addEventListener("resize", show);
    return () => window.removeEventListener("resize", show);
  }, [id]);
  return (
    <>
      {children}
      {state && active ? <Placed id={id} state={state} /> : null}
      {stopped ? (
        <p className={styles.notice} role="status">
          Dette er et eksempel, så knappen gjør ingenting her.
        </p>
      ) : null}
    </>
  );
}

function Placed({ id, state }: { id: SituationId; state: FrameState }) {
  const spot = resolveSpot(state.setup.config, id);
  const host = useHost(id, spot);
  // Bare første gang. Når oppsettet byttes, skal siden bli stående der den er rullet.
  const revealed = useRef(false);
  useEffect(() => {
    if (!host || revealed.current) return;
    revealed.current = true;
    reveal(id);
  }, [host, id]);
  return host ? createPortal(<Message id={id} spot={spot} replay={state.replay} />, host) : null;
}
