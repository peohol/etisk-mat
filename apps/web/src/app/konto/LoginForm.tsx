"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { CODE_REMEMBERED_MS, RESEND_WAIT_SECONDS, completesLoginCode } from "@/lib/auth/login-code";
import { sendLoginCode, verifyLoginCode } from "./actions";
import { CodeField } from "./CodeField";
import { PasskeyLogin } from "./PasskeyLogin";
import { QrLogin } from "./QrLogin";

interface SentCode {
  email: string;
  sentAt: number;
}

/* På mobil bytter man til e-posten for å hente koden, og nettleseren kan laste siden på nytt når man
   kommer tilbake. Steget huskes derfor i fanen. Bare adressen og tidspunktet lagres, aldri koden. */
const STORAGE_KEY = "etisk-mat:innloggingskode";

function readSentCode(): SentCode | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null") as SentCode | null;
    return saved?.email && Date.now() - saved.sentAt < CODE_REMEMBERED_MS ? saved : null;
  } catch {
    return null;
  }
}

function writeSentCode(sent: SentCode | null): void {
  try {
    if (sent) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(sent));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Uten lagring virker flyten som før, så lenge siden ikke lastes på nytt.
  }
}

/** Sekunder til man kan be om en ny kode. */
function useResendWait(sentAt: number): number {
  const remaining = () =>
    Math.max(0, Math.ceil((sentAt + RESEND_WAIT_SECONDS * 1000 - Date.now()) / 1000));
  const [seconds, setSeconds] = useState(remaining);
  useEffect(() => {
    setSeconds(remaining());
    const timer = setInterval(() => setSeconds(remaining()), 1000);
    return () => clearInterval(timer);
  }, [sentAt]);
  return seconds;
}

/**
 * Innlogging med engangskode på e-post: adresse → kode. Samme skjema for nye og eksisterende kontoer. Den som har en
 * passkey, eller er innlogget på mobilen, kan bruke det i stedet.
 */
export function LoginForm({ next, passkeys }: { next?: string; passkeys: boolean }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<SentCode | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const saved = readSentCode();
    if (!saved) return;
    setSent(saved);
    setEmail(saved.email);
  }, []);

  function goTo(nextSent: SentCode | null) {
    writeSentCode(nextSent);
    setSent(nextSent);
    setCode("");
  }

  function send(address: string) {
    setError(null);
    startTransition(async () => {
      const result = await sendLoginCode(address);
      if (result.email) goTo({ email: result.email, sentAt: Date.now() });
      setError(result.error ?? null);
    });
  }

  /**
   * Ved suksess sender serveren brukeren videre, så vi får bare et svar når koden er feil. Steget glemmes derfor
   * før koden sjekkes, og huskes igjen hvis den ikke ble godtatt.
   */
  function verify(current: SentCode, enteredCode: string) {
    setError(null);
    startTransition(async () => {
      writeSentCode(null);
      const result = await verifyLoginCode(current.email, enteredCode, next);
      if (!result?.error) return;
      writeSentCode(current);
      setError(result.error);
    });
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (sent) verify(sent, code);
    else send(email);
  }

  const errorText = error ? (
    <p className="em-formerror" role="alert" style={{ margin: 0 }}>
      {error}
    </p>
  ) : null;
  const formStyle = { display: "flex", flexDirection: "column", gap: 14 } as const;
  return (
    <div
      className="em-card em-card--pad"
      style={{ maxWidth: 420, marginInline: "auto", width: "100%" }}
    >
      <h2 className="em-display" style={{ fontSize: 19, marginBottom: 12 }}>
        {showQr ? "Logg inn med mobilen" : sent ? "Skriv inn koden" : "Logg inn"}
      </h2>

      {showQr ? (
        <QrLogin next={next} onCancel={() => setShowQr(false)} />
      ) : sent ? (
        <form onSubmit={onSubmit} style={formStyle}>
          <p style={{ fontSize: 14, margin: 0 }}>
            Vi har sendt en kode til <strong>{sent.email}</strong>. Finner du den ikke, se i
            søppelposten.
          </p>
          <CodeField
            value={code}
            onChange={(value) => {
              setCode(value);
              if (completesLoginCode(code, value)) verify(sent, value);
            }}
            disabled={pending}
          />
          {errorText}
          <button type="submit" disabled={pending} className="em-btn em-btn--primary em-btn--block">
            {pending ? "Vent litt …" : "Logg inn"}
          </button>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <ResendButton
              sentAt={sent.sentAt}
              disabled={pending}
              onResend={() => send(sent.email)}
            />
            <button
              type="button"
              onClick={() => {
                goTo(null);
                setError(null);
              }}
              className="em-btn em-btn--ghost em-btn--sm"
            >
              Bytt e-post
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={onSubmit} style={formStyle}>
          <p style={{ fontSize: 14, margin: 0 }}>
            Vi sender en engangskode til e-posten din. Har du ikke konto, blir den opprettet.
          </p>
          <label className="em-field">
            E-post
            <input
              type="email"
              name="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="em-input"
            />
          </label>
          {errorText}
          <button type="submit" disabled={pending} className="em-btn em-btn--primary em-btn--block">
            {pending ? "Sender …" : "Send kode"}
          </button>
          <div className="em-loginalternatives">
            {passkeys ? <PasskeyLogin next={next} onError={setError} /> : null}
            {/* På en mobil er det ingen annen mobil å skanne med. */}
            <button
              type="button"
              onClick={() => {
                setError(null);
                setShowQr(true);
              }}
              className="em-btn em-btn--ghost em-btn--block em-loginalternatives__qr"
            >
              Skann QR-kode med mobilen
            </button>
          </div>
        </form>
      )}

      <p className="em-faint" style={{ fontSize: 12, marginTop: 12 }}>
        Du holder deg innlogget på denne enheten til du logger ut. Vi lagrer bare e-postadressen
        din, ikke navn, adresse eller andre personopplysninger.
      </p>
    </div>
  );
}

function ResendButton({
  sentAt,
  disabled,
  onResend,
}: {
  sentAt: number;
  disabled: boolean;
  onResend: () => void;
}) {
  const wait = useResendWait(sentAt);
  return (
    <button
      type="button"
      onClick={onResend}
      disabled={disabled || wait > 0}
      className="em-btn em-btn--ghost em-btn--sm"
    >
      {wait > 0 ? `Send ny kode (${wait} s)` : "Send ny kode"}
    </button>
  );
}
