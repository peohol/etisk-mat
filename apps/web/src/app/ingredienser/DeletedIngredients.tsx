"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useActionLoading } from "@/components/NavigationLoader";
import { restoreIngredient } from "./[slug]/admin-data-actions";

/** Slettede ingredienser, bare for admin: ett klikk legger ingrediensen tilbake med alt den hadde. */
export function DeletedIngredients({
  ingredients,
}: {
  ingredients: readonly { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  useActionLoading(pending);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  if (ingredients.length === 0 && message === null) return null;

  return (
    <details className="em-card em-card--pad">
      <summary style={{ cursor: "pointer", fontWeight: 600 }}>
        Slettede ingredienser ({ingredients.length})
      </summary>
      <p className="em-faint" style={{ fontSize: 12.5 }}>
        Vises bare for deg som administrator. Angrer du en sletting, kommer ingrediensen tilbake med
        navn, kategori, bilde og data som før.
      </p>
      <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 8 }}>
        {ingredients.map(({ id, name }) => (
          <li
            key={id}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <span>{name}</span>
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              aria-label={`Angre sletting av ${name}`}
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await restoreIngredient({ ingredientId: id });
                  setMessage(
                    result.ok
                      ? { text: `${name} er tilbake.`, isError: false }
                      : { text: result.error, isError: true },
                  );
                  if (result.ok) router.refresh();
                })
              }
            >
              Angre sletting
            </button>
          </li>
        ))}
      </ul>
      {message ? (
        <p
          role={message.isError ? "alert" : "status"}
          style={{
            fontSize: 12.5,
            marginBottom: 0,
            color: message.isError ? "var(--em-danger)" : "var(--em-good)",
          }}
        >
          {message.text}
        </p>
      ) : null}
    </details>
  );
}
