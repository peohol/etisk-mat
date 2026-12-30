import type { Setup } from "./presets";

/* Forbindelsen mellom verkstedet og siden i ramma. Begge ligger på samme adresse, så verkstedet legger oppsettet rett i
   vinduet til siden, og siden tegner seg på nytt uten å lastes. */

export interface FrameState {
  setup: Setup;
  /** Øker når animasjonen skal spilles på nytt. */
  replay: number;
}
export const FRAME_EVENT = "illustrasjoner";
type Linked = Window & { __illustrasjoner?: FrameState };

export const readState = (): FrameState | null => (window as Linked).__illustrasjoner ?? null;
export function writeState(view: Window, state: FrameState): void {
  (view as Linked).__illustrasjoner = state;
  view.dispatchEvent(new Event(FRAME_EVENT));
}
