"use client";

import { useEffect } from "react";
import { EmptyState } from "@etisk-mat/ui";
import { describePageError } from "@/lib/page-error";

/** Feilsiden for alle sider utenfor admin. Toppmenyen står, så man kan gå videre til en annen side. */
export default function PageError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error("Feil på siden:", error);
  }, [error]);
  const { title, text } = describePageError(error);

  return (
    <div className="emd-page" role="alert">
      <EmptyState
        illustration={{ name: "feilside", height: 160 }}
        heading="h1"
        title={title}
        text={text}
        action={
          <button
            type="button"
            className="em-btn em-btn--primary"
            onClick={() => window.location.reload()}
          >
            Prøv igjen
          </button>
        }
      />
    </div>
  );
}
