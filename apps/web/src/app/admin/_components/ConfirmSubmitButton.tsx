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
}: {
  confirmText: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="submit"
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
