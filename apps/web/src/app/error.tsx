"use client";

import { useEffect } from "react";
import { Icon } from "@etisk-mat/ui";
import { describePageError } from "@/lib/page-error";

/** Feilsiden for alle sider utenfor admin. Toppmenyen står, så man kan gå videre til en annen side. */
export default function PageError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error("Feil på siden:", error);
  }, [error]);
  const { title, text } = describePageError(error);

  return (
    <div className="emd-page">
      <div className="em-empty" role="alert">
        <span className="em-empty__icon">
          <Icon name="missing" size={24} />
        </span>
        <h1 className="em-display" style={{ fontSize: 22 }}>
          {title}
        </h1>
        <p className="em-muted" style={{ fontSize: 15, maxWidth: 360, lineHeight: 1.5 }}>
          {text}
        </p>
        <button
          type="button"
          className="em-btn em-btn--primary"
          onClick={() => window.location.reload()}
        >
          Prøv igjen
        </button>
      </div>
    </div>
  );
}
