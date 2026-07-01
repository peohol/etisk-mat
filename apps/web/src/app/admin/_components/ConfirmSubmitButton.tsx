"use client";

/**
 * Delt submit-knapp som ber om bekreftelse (`window.confirm`) før skjemaet sendes. Brukes til angre-/
 * irreversible admin-handlinger (review-angre ADR 0122, oppskrifts-overlegg-angre ADR 0132) så et
 * utilsiktet klikk ikke utfører handlingen uten et bevisst valg. Avbryter innsendingen hvis brukeren
 * avviser dialogen.
 */
export function ConfirmSubmitButton({
  confirmText,
  className,
  children,
  name,
  value,
}: {
  confirmText: string;
  className?: string;
  children: React.ReactNode;
  /** Valgfritt navn/verdi når knappen er én av flere submit-valg i samme skjema (f.eks. decision=approved). */
  name?: string;
  value?: string;
}) {
  return (
    <button
      type="submit"
      {...(name ? { name } : {})}
      {...(value !== undefined ? { value } : {})}
      className={className}
      onClick={(event) => {
        if (!window.confirm(confirmText)) {
          event.preventDefault();
        }
      }}
    >
      {children}
    </button>
  );
}
