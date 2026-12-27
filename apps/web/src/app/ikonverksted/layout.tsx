import type { Metadata } from "next";
import type { ReactNode } from "react";
import styles from "./workshop.module.css";

export const metadata: Metadata = {
  title: "Ikonverksted – Etisk mat",
  robots: { index: false, follow: false },
};

/** Klassen skjuler appens egen meny her, så den ikke forveksles med menyen som vises i utsnittene. */
export default function WorkshopLayout({ children }: { children: ReactNode }) {
  return <div className={`emd-page ${styles.root}`}>{children}</div>;
}
