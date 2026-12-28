"use client";

import type { ReactNode } from "react";
import { ExampleContext, type Example } from "@/lib/example";

/** Rammen rundt et eksempel. Knappene ser ut som i appen, men ingenting blir lagret. */
export function ExampleFrame({ children, ...example }: Example & { children: ReactNode }) {
  return (
    <ExampleContext.Provider value={example}>
      <div style={{ display: "contents" }} onSubmitCapture={(event) => event.preventDefault()}>
        {children}
      </div>
    </ExampleContext.Provider>
  );
}
