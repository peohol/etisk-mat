"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { pollQrLogin, startQrLogin, type QrLoginView } from "./qr-actions";

const POLL_MS = 2000;

type State =
  | { step: "loading" }
  | { step: "waiting"; login: QrLoginView; svg: string }
  | { step: "stopped"; message: string };

const STOPPED = {
  expired: "QR-koden er utløpt.",
  denied: "Innloggingen ble avslått på mobilen, eller feil tall ble valgt.",
} as const;

/** QR-koden på PC-en. Mobilen godkjenner på `/konto/godkjenn`, og denne siden spør jevnlig om det er gjort. */
export function QrLogin({ next, onCancel }: { next?: string; onCancel: () => void }) {
  const [state, setState] = useState<State>({ step: "loading" });
  const started = useRef(false);

  const start = useCallback(async () => {
    setState({ step: "loading" });
    const [login, { renderSVG }] = await Promise.all([startQrLogin(), import("uqr")]);
    if ("error" in login) return setState({ step: "stopped", message: login.error });
    const url = `${window.location.origin}/konto/godkjenn?k=${login.approveSecret}`;
    setState({ step: "waiting", login, svg: renderSVG(url, { border: 2 }) });
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start();
  }, [start]);

  const waitingFor = state.step === "waiting" ? state.login.approveSecret : null;
  useEffect(() => {
    if (!waitingFor) return;
    let timer: ReturnType<typeof setTimeout>;
    let active = true;
    // Neste spørsmål sendes først når det forrige er besvart, så de aldri hoper seg opp.
    const poll = async () => {
      try {
        const result = await pollQrLogin(waitingFor, next);
        if (!active || !result) return;
        if ("error" in result) return setState({ step: "stopped", message: result.error });
        if (result.status !== "pending") {
          return setState({ step: "stopped", message: STOPPED[result.status] });
        }
      } catch {
        // Et kort nettbrudd. Vi spør igjen til koden er utløpt.
      }
      if (active) timer = setTimeout(poll, POLL_MS);
    };
    timer = setTimeout(poll, POLL_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [waitingFor, next]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {state.step === "waiting" ? (
        <>
          <ol
            style={{
              fontSize: 14,
              margin: 0,
              paddingLeft: 20,
              listStyle: "decimal",
              lineHeight: 1.6,
            }}
          >
            <li>Åpne kameraet på en mobil der du er innlogget på Etisk mat.</li>
            <li>Skann koden og åpne lenken.</li>
            <li>
              Velg tallet <strong>{state.login.confirmNumber}</strong> på mobilen.
            </li>
          </ol>
          <div
            role="img"
            aria-label="QR-kode for innlogging"
            style={{ width: 220, maxWidth: "100%", marginInline: "auto" }}
            dangerouslySetInnerHTML={{ __html: state.svg }}
          />
          <p
            className="em-display"
            style={{ fontSize: 34, margin: 0, textAlign: "center", letterSpacing: 2 }}
          >
            {state.login.confirmNumber}
          </p>
        </>
      ) : (
        <p role="status" style={{ fontSize: 14, margin: 0 }}>
          {state.step === "loading" ? "Lager QR-kode …" : state.message}
        </p>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {state.step === "stopped" ? (
          <button
            type="button"
            onClick={() => void start()}
            className="em-btn em-btn--primary em-btn--sm"
          >
            Lag ny QR-kode
          </button>
        ) : null}
        <button type="button" onClick={onCancel} className="em-btn em-btn--ghost em-btn--sm">
          Logg inn på en annen måte
        </button>
      </div>
    </div>
  );
}
