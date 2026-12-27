import Link from "next/link";
import { Icon } from "@etisk-mat/ui";
import styles from "./workshop.module.css";

const PAGES = [
  { href: "/ikonverksted", label: "I appen" },
  { href: "/ikonverksted/oversikt", label: "Alle ikonene" },
] as const;

export function WorkshopHeader({
  current,
  lede,
}: {
  current: (typeof PAGES)[number]["href"];
  lede: string;
}) {
  return (
    <header className={styles.header}>
      <Link href="/" className="emd-back">
        <Icon name="back" size={15} /> Etisk mat
      </Link>
      <h1 className="emd-h1">Ikonverksted</h1>
      <p className={`em-muted ${styles.lede}`}>{lede}</p>
      <nav className={styles.pages} aria-label="Ikonverksted">
        {PAGES.map(({ href, label }) => (
          <Link key={href} href={href} aria-current={href === current ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
