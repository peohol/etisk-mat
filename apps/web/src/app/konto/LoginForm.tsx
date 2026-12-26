"use client";

import { useEffect, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { CODE_REMEMBERED_MS, RESEND_WAIT_SECONDS } from "@/lib/auth/login-code";
import { sendLoginCode, signInWithPassword, verifyLoginCode, type AuthResult } from "./actions";
import { CodeField } from "./CodeField";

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

function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="em-btn em-btn--ghost em-btn--sm">
      {children}
    </button>
  );
}

/**
 * Innlogging med engangskode på e-post: adresse → kode. Samme skjema for nye og eksisterende kontoer.
 * Passord ligger igjen som en midlertidig reserve til kodene er bekreftet i drift.
 */
export function LoginForm({ next }: { next?: string }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState<SentCode | null>(null);
  const [usePassword, setUsePassword] = useState(false);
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

  /** Steget glemmes før koden sjekkes, for ved suksess forlater vi siden. Det huskes igjen hvis koden er feil. */
  async function verify(current: SentCode): Promise<AuthResult> {
    writeSentCode(null);
    const result = await verifyLoginCode(current.email, code, next);
    if (result?.error) writeSentCode(current);
    return result;
  }

  /** Ved suksess sender serveren brukeren videre; vi får bare et svar når noe er galt. */
  function submit(event: FormEvent, action: () => Promise<AuthResult>) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await action();
      setError(result?.error ?? null);
    });
  }

  const errorText = error ? (
    <p className="em-formerror" role="alert" style={{ margin: 0 }}>
      {error}
    </p>
  ) : null;
  const formStyle = { display: "flex", flexDirection: "column", gap: 14 } as const;
  const emailField = (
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
  );

  return (
    <div
      className="em-card em-card--pad"
      style={{ maxWidth: 420, marginInline: "auto", width: "100%" }}
    >
      <h2 className="em-display" style={{ fontSize: 19, marginBottom: 12 }}>
        {sent && !usePassword ? "Skriv inn koden" : "Logg inn"}
      </h2>

      {usePassword ? (
        <form
          onSubmit={(event) => submit(event, () => signInWithPassword(email, password, next))}
          style={formStyle}
        >
          {emailField}
          <label className="em-field">
            Passord
            <input
              type="password"
              name="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="em-input"
            />
          </label>
          {errorText}
          <button type="submit" disabled={pending} className="em-btn em-btn--primary em-btn--block">
            {pending ? "Vent litt …" : "Logg inn"}
          </button>
          <LinkButton
            onClick={() => {
              setUsePassword(false);
              setError(null);
            }}
          >
            Bruk kode på e-post
          </LinkButton>
        </form>
      ) : sent ? (
        <form onSubmit={(event) => submit(event, () => verify(sent))} style={formStyle}>
          <p style={{ fontSize: 14, margin: 0, lineHeight: 1.5 }}>
            Vi har sendt en kode til <strong>{sent.email}</strong>. Finner du den ikke, se i
            søppelposten.
          </p>
          <CodeField value={code} onChange={setCode} disabled={pending} />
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
            <LinkButton
              onClick={() => {
                goTo(null);
                setError(null);
              }}
            >
              Bytt e-post
            </LinkButton>
          </div>
        </form>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send(email);
          }}
          style={formStyle}
        >
          <p style={{ fontSize: 14, margin: 0, lineHeight: 1.5 }}>
            Vi sender en engangskode til e-posten din. Har du ikke konto, blir den opprettet.
          </p>
          {emailField}
          {errorText}
          <button type="submit" disabled={pending} className="em-btn em-btn--primary em-btn--block">
            {pending ? "Sender …" : "Send kode"}
          </button>
          <LinkButton
            onClick={() => {
              setUsePassword(true);
              setError(null);
            }}
          >
            Bruk passord
          </LinkButton>
        </form>
      )}

      <p className="em-faint" style={{ fontSize: 12, lineHeight: 1.5, marginTop: 12 }}>
        Vi lagrer bare e-postadressen din, ikke navn, adresse eller andre personopplysninger.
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
