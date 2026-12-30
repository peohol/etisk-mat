"use client";

import { useLayoutEffect } from "react";
import { applyTheme } from "@/lib/theme";

/** Når React bygger hele siden på nytt etter en feil, forsvinner `data-theme` fra <html>. Denne setter den tilbake. */
export function ThemeKeeper() {
  useLayoutEffect(applyTheme, []);
  return null;
}
