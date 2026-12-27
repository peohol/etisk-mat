"use client";

import { useState, useTransition } from "react";
import { disconnectAgent } from "./agent-actions";

export interface ConnectedAgentView {
  id: string;
  name: string;
  /** «Koblet til 27. desember 2026. Sist brukt 28. desember 2026.» */
  detail: string;
}

/** KI-assistentene brukeren har koblet til, og frakobling. */
export function ConnectedAgents({ agents }: { agents: ConnectedAgentView[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function disconnect(id: string) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await disconnectAgent(id);
        setError(result.error ?? null);
      } catch {
        setError("Fikk ikke svar fra serveren. Prøv igjen.");
      }
    });
  }

  return (
    <div
      className="em-card em-card--pad"
      style={{ display: "flex", flexDirection: "column", gap: 12 }}
    >
      <div>
        <h2 className="em-display" style={{ fontSize: 17 }}>
          KI-assistenter
        </h2>
        <p className="em-muted" style={{ fontSize: 13.5, marginTop: 4, lineHeight: 1.5 }}>
          Disse kan lese preferansene dine og hva du har hjemme, for å hjelpe deg med å planlegge
          måltider. De kan ikke endre noe. «Logg ut på alle enheter» kobler dem ikke fra.
        </p>
      </div>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
        {agents.map((agent) => (
          <li
            key={agent.id}
            style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}
          >
            <span style={{ flex: "1 1 180px", fontSize: 14 }}>
              <strong>{agent.name}</strong>
              <span className="em-muted" style={{ display: "block", fontSize: 12.5 }}>
                {agent.detail}
              </span>
            </span>
            <button
              type="button"
              disabled={pending}
              onClick={() => disconnect(agent.id)}
              aria-label={`Koble fra ${agent.name}`}
              className="em-btn em-btn--ghost em-btn--sm"
            >
              Koble fra
            </button>
          </li>
        ))}
      </ul>
      {error ? (
        <p className="em-formerror" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
