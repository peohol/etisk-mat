"use client";

import { useEffect, useRef, useState } from "react";
import type { FilmOptions } from "./engine/film";
import { filmLayer } from "./film-layer";
import styles from "./samples.module.css";

/** En illustrasjon i verkstedets egne prøver, med eller uten filmkorn. */
export function FilmDrawing({
  src,
  film,
  width,
  density,
}: {
  src: string;
  film: FilmOptions | null;
  /** Største bredde i CSS-piksler. */
  width: number;
  density: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [layer, setLayer] = useState<string | null>(null);
  const key = JSON.stringify(film);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setSize({ width: element.offsetWidth, height: element.offsetHeight }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const options = JSON.parse(key) as FilmOptions | null;
    let stopped = false;
    if (!options || !size?.width) setLayer(null);
    else {
      filmLayer({ src, ...size, density }, options)
        .catch(() => null)
        .then((url) => (stopped ? undefined : setLayer(url)));
    }
    return () => {
      stopped = true;
    };
  }, [src, key, size, density]);

  return (
    <span ref={ref} className={styles.drawing} style={{ width }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- en liten vektortegning */}
      <img src={src} alt="" />
      {/* eslint-disable-next-line @next/next/no-img-element -- laget her og nå, ikke hentet */}
      {layer ? <img src={layer} alt="" /> : null}
    </span>
  );
}
