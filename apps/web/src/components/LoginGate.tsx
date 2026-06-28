import Link from "next/link";
import { Icon } from "@etisk-mat/ui";

/* Vises på sider som krever innlogging (handleliste, favoritter) når brukeren ikke er logget inn.
   Forklarer i klartekst at man trenger en bruker, og lenker til innlogging/registrering på /konto.
   `next` er stien brukeren skal sendes tilbake til etter innlogging (settes per låst side). */
export function LoginGate({ title, body, next }: { title: string; body: string; next?: string }) {
  const href = next ? `/konto?neste=${encodeURIComponent(next)}` : "/konto";
  return (
    <div
      className="em-card em-card--pad"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        gap: 12,
        maxWidth: 520,
        marginInline: "auto",
      }}
    >
      <span
        style={{
          width: 44,
          height: 44,
          borderRadius: 12,
          background: "var(--em-accent-soft)",
          color: "var(--em-accent-ink)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name="user" size={22} />
      </span>
      <h2 className="em-display" style={{ fontSize: 20 }}>
        {title}
      </h2>
      <p className="em-muted" style={{ fontSize: 14.5, lineHeight: 1.55, margin: 0 }}>
        {body}
      </p>
      <Link href={href} className="em-btn em-btn--primary">
        Logg inn eller opprett bruker
      </Link>
    </div>
  );
}
