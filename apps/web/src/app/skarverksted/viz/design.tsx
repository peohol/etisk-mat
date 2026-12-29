"use client";

import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { FRAME_DESIGN, FRAME_EVENT } from "../frame-boot";
import {
  colorDesign,
  qualityDesign,
  surfaceDesign,
  type ColorDesign,
  type QualityDesign,
  type ScoreConfig,
  type Surface,
  type SurfaceDesign,
} from "../settings";

/* Designet komponentene tegnes med. Verkstedet legger det på vinduet til siden i ramma. Utenfor verkstedet finnes det ikke
 * noe design der, og da vises skårene som i dag. */

const TODAY: ScoreConfig = {};
type FrameWindow = Window & { [FRAME_DESIGN]?: ScoreConfig };

const subscribe = (onChange: () => void) => {
  window.addEventListener(FRAME_EVENT, onChange);
  return () => window.removeEventListener(FRAME_EVENT, onChange);
};
const fromWindow = () => (window as FrameWindow)[FRAME_DESIGN] ?? TODAY;

const OwnDesign = createContext<ScoreConfig | null>(null);

/** Gir en del av siden sitt eget design, for eksempel i galleriet. */
export function WithDesign({ config, children }: { config: ScoreConfig; children: ReactNode }) {
  return <OwnDesign.Provider value={config}>{children}</OwnDesign.Provider>;
}

export function useScoreConfig(): ScoreConfig {
  const own = useContext(OwnDesign);
  const fromFrame = useSyncExternalStore(subscribe, fromWindow, () => TODAY);
  return own ?? fromFrame;
}

export interface Design {
  surface: Surface;
  look: SurfaceDesign;
  color: ColorDesign;
  quality: QualityDesign;
}

export function useDesign(surface: Surface): Design {
  const config = useScoreConfig();
  return useMemo(
    () => ({
      surface,
      look: surfaceDesign(config, surface),
      color: colorDesign(config),
      quality: qualityDesign(config),
    }),
    [config, surface],
  );
}
