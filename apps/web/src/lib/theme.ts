import { deviceStorage } from "./preferences/local";

/* Lys og mørk modus. Skriptet setter `data-theme` på <html> før siden tegnes, så den aldri blinker i feil
   farge. Fargene ligger i globals.css, og reglene i design/farger.md. */

export const THEMES = [
  { value: "auto", label: "Automatisk" },
  { value: "light", label: "Lyst" },
  { value: "dark", label: "Mørkt" },
] as const;
export type ThemeChoice = (typeof THEMES)[number]["value"];

export const THEME_KEY = "etiskmat.theme.v1";
const THEME_EVENT = "etiskmat:theme";

/**
 * Kjøres i <head>, og blir liggende og følge med på enheten og andre faner. Valget sendes også med
 * hendelsen, så det virker selv om nettleseren nekter lagring.
 */
export const THEME_SCRIPT = `(()=>{
const dark=matchMedia("(prefers-color-scheme: dark)");
const apply=(event)=>{
let choice=event&&event.detail;
try{choice=choice||localStorage.getItem("${THEME_KEY}")}catch{}
document.documentElement.dataset.theme=choice==="dark"||choice==="light"?choice:dark.matches?"dark":"light"
};
apply();
dark.addEventListener("change",apply);
addEventListener("storage",apply);
addEventListener("${THEME_EVENT}",apply)
})()`;

/** Setter `data-theme` på nytt. */
export function applyTheme(): void {
  window.dispatchEvent(new Event(THEME_EVENT));
}

/** Valget på denne enheten. Uten et gyldig valg følger appen enheten. */
export function readTheme(): ThemeChoice {
  const saved = deviceStorage.get(THEME_KEY);
  return THEMES.find(({ value }) => value === saved)?.value ?? "auto";
}

export function saveTheme(choice: ThemeChoice): void {
  deviceStorage.set(THEME_KEY, choice);
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: choice }));
}
