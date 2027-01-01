"use client";

import { useOptimistic, useState, useTransition } from "react";
import type { AuthResult } from "@/lib/auth/auth-result";
import { disconnectAgent, setAgentCalendarAccess } from "./agent-actions";

export interface ConnectedAgentView {
  id: string;
  name: string;
  /** «Koblet til 27. desember 2026. Sist brukt 28. desember 2026.» */
  detail: string;
  /** Om den kan se og endre kalenderen. Null når kalenderen ikke er åpen for KI-assistenter. */
  calendarAccess: boolean | null;
}

/** KI-assistentene brukeren har koblet til, og frakobling. */
export function ConnectedAgents({ agents }: { agents: ConnectedAgentView[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [shown, setAccess] = useOptimistic(
    agents,
    (current, { id, allowed }: { id: string; allowed: boolean }) =>
      current.map((agent) => (agent.id === id ? { ...agent, calendarAccess: allowed } : agent)),
  );

  function run(action: () => Promise<AuthResult>, before?: () => void) {
    setError(null);
    startTransition(async () => {
      before?.();
      try {
        const result = await action();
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
        <p className="em-muted" style={{ fontSize: 13.5, marginTop: 4 }}>
          Disse kan lese preferansene dine og hva du har hjemme, for å hjelpe deg med å planlegge
          måltider. Kalenderen din ser og endrer de bare når du slår det på. «Logg ut på alle
          enheter» kobler dem ikke fra.
        </p>
      </div>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
        {shown.map((agent) => (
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
              onClick={() => run(() => disconnectAgent(agent.id))}
              aria-label={`Koble fra ${agent.name}`}
              className="em-btn em-btn--ghost em-btn--sm"
            >
              Koble fra
            </button>
            {agent.calendarAccess === null ? null : (
              <label className="emd-options__choice" style={{ flexBasis: "100%", fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={agent.calendarAccess}
                  disabled={pending}
                  onChange={({ target: { checked: allowed } }) =>
                    run(
                      () => setAgentCalendarAccess(agent.id, allowed),
                      () => setAccess({ id: agent.id, allowed }),
                    )
                  }
                />
                <span>
                  Se og endre kalenderen
                  <small className="em-muted" style={{ display: "block", fontSize: 12.5 }}>
                    Også det du har laget før. Du ser hva {agent.name} endrer, og kan angre det.
                  </small>
                </span>
              </label>
            )}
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
