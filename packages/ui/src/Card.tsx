import type { ReactNode } from "react";

interface CardProps {
  children: ReactNode;
  title?: ReactNode;
}

/** Enkelt kort med valgfri tittel. */
export function Card({ children, title }: CardProps) {
  return (
    <div className="em-card em-card--pad">
      {title ? (
        <h3 className="em-cardtitle" style={{ marginBottom: 12 }}>
          {title}
        </h3>
      ) : null}
      {children}
    </div>
  );
}
