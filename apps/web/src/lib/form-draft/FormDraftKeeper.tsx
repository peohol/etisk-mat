"use client";

import { useEffect, useRef, useState } from "react";
import {
  collectDraft,
  fieldsToRestore,
  parseStoredDraft,
  shouldDiscardDraft,
  type StoredDraft,
} from "./draft";
import { DRAFT_SUBMISSION_FIELD } from "./field";

type TextField = HTMLInputElement | HTMLTextAreaElement;

const TEXT_INPUT_TYPES = new Set(["text", "url", "search", "email", "number"]);

function textFields(form: HTMLFormElement): TextField[] {
  return Array.from(form.elements).filter(
    (element): element is TextField =>
      (element instanceof HTMLTextAreaElement ||
        (element instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(element.type))) &&
      element.name.length > 0,
  );
}

/** Fanens eget lager: overlever omlasting, navigasjon og innlogging i samme fane, men deles ikke med andre faner. */
function tabStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null; // lagring slått av – skjemaet virker som før, bare uten utkast
  }
}

function newSubmissionId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Husker tekstfeltene i et skjema som utkast i fanen til serveren har bekreftet nettopp den
 * innsendingen. Teksten overlever dermed feilmeldinger, utløpt innlogging, nettbrudd og omlasting.
 * Utkastet fylles bare inn i tomme felt. Hver innsending får en id (skjult felt), og serveren sender
 * id-en tilbake i bekreftelsen; bare utkastet med samme id slettes. Plasseres inne i skjemaet.
 */
export function FormDraftKeeper({
  formId,
  storageKey,
  confirmedSubmission,
}: {
  formId: string;
  storageKey: string;
  /** Id-en serveren har bekreftet lagret (fra adressen), ellers `undefined`. */
  confirmedSubmission: string | undefined;
}) {
  const [restored, setRestored] = useState(false);
  const submissionField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const form = document.getElementById(formId);
    const storage = tabStorage();
    if (!(form instanceof HTMLFormElement) || !storage) return;
    const draftKey = `utkast:${storageKey}`;

    const write = (draft: StoredDraft | null) => {
      try {
        if (draft) storage.setItem(draftKey, JSON.stringify(draft));
        else storage.removeItem(draftKey);
      } catch {
        // Fullt lager e.l.: skjemaet virker fortsatt, bare uten utkast.
      }
    };

    const stored = parseStoredDraft(storage.getItem(draftKey));
    if (shouldDiscardDraft(stored, confirmedSubmission)) {
      write(null);
    } else if (stored) {
      const fields = textFields(form);
      const current = new Map(fields.map((field) => [field.name, field.value] as const));
      const restore = fieldsToRestore(stored.fields, current);
      for (const [name, value] of restore) {
        const field = fields.find((candidate) => candidate.name === name);
        if (field) field.value = value;
      }
      if (restore.length > 0) setRestored(true);
    }

    const snapshot = () =>
      collectDraft(textFields(form).map((field) => [field.name, field.value] as const));
    // Ny tekst etter en innsending hører ikke til den innsendingen, så den mister id-en.
    const save = () => {
      const fields = snapshot();
      write(fields ? { fields } : null);
    };
    const markSent = () => {
      const id = newSubmissionId();
      if (submissionField.current) submissionField.current.value = id;
      const fields = snapshot();
      write(fields ? { fields, sentAs: id } : null);
    };
    form.addEventListener("input", save);
    form.addEventListener("submit", markSent);
    return () => {
      form.removeEventListener("input", save);
      form.removeEventListener("submit", markSent);
    };
  }, [formId, storageKey, confirmedSubmission]);

  return (
    <>
      <input ref={submissionField} type="hidden" name={DRAFT_SUBMISSION_FIELD} defaultValue="" />
      {restored ? (
        <p className="text-sm text-gray-700" role="status">
          Vi tok vare på det du skrev sist. Det er fylt inn igjen under.
        </p>
      ) : null}
    </>
  );
}
