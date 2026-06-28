"use client";

/**
 * Submit-knapp som ber om bekreftelse før skjemaet sendes (ADR 0122, slice 5). Brukes til angre-
 * handlingene i admin-review, så et utilsiktet klikk ikke åpner et issue / legger en kandidat tilbake
 * i køen uten et bevisst valg. Avbryter innsendingen hvis brukeren avviser dialogen.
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
