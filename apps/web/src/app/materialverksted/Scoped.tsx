"use client";

import { useId, type ReactNode, type Ref } from "react";
import type { Skin } from "./skin";
import styles from "./samples.module.css";

/** En liten bit av appen med sine egne materialer, midt i verkstedet. Stilen gjelder bare inne i denne. */
export function Scoped({
  rootRef,
  skin,
  dark,
  className = "",
  children,
}: {
  rootRef: Ref<HTMLDivElement>;
  skin: Skin | null;
  dark: boolean;
  className?: string;
  children: ReactNode;
}) {
  const id = `prove-${useId().replace(/\W/g, "")}`;
  return (
    <div
      ref={rootRef}
      id={id}
      className={`${styles.scope} ${className}`}
      data-dark={dark}
      data-ready={!!skin}
    >
      {skin ? <style>{skin.css.replaceAll(".em-app", `#${id}`)}</style> : null}
      {skin ? children : <p className={styles.making}>Lager prøven …</p>}
    </div>
  );
}
