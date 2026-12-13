"use client";

import { useEffect, useState } from "react";
import { collectDraft, fieldsToRestore, parseDraft, shouldDiscardDraft } from "./draft";

type TextField = HTMLInputElement | HTMLTextAreaElement;

const TEXT_INPUT_TYPES = new Set(["text", "url", "search", "email", "number", ""]);

function textFields(form: HTMLFormElement): TextField[] {
  return Array.from(form.elements).filter(
    (element): element is TextField =>
      (element instanceof HTMLTextAreaElement ||
        (element instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(element.type))) &&
      element.name.length > 0,
  );
}

function safeStorage(kind: "local" | "session"): Storage | null {
  try {
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null; // f.eks. privat modus med lagring slått av – skjemaet virker som før
  }
}

/**
 * Husker tekstfeltene i et skjema som utkast i nettleseren til serveren har bekreftet innsendingen.
 * Teksten overlever dermed feilmeldinger, utløpt innlogging, nettbrudd og navigasjon. Utkastet fylles
 * bare inn i tomme felt, og slettes når `saved` er sann etter en innsending fra denne fanen.
 */
export function FormDraftKeeper({
  formId,
  storageKey,
  saved,
}: {
  formId: string;
  storageKey: string;
  /** Sann når siden viser at innsendingen er lagret. */
  saved: boolean;
}) {
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    const form = document.getElementById(formId);
    if (!(form instanceof HTMLFormElement)) return;
    const local = safeStorage("local");
    const session = safeStorage("session");
    if (!local) return;
    const draftKey = `utkast:${storageKey}`;
    const sentKey = `${draftKey}:sendt`;

    const submittedHere = session?.getItem(sentKey) === "1";
    session?.removeItem(sentKey);
    if (shouldDiscardDraft(saved, submittedHere)) {
      local.removeItem(draftKey);
    } else {
      const draft = parseDraft(local.getItem(draftKey));
      if (draft) {
        const fields = textFields(form);
        const current = new Map(fields.map((field) => [field.name, field.value] as const));
        const restore = fieldsToRestore(draft, current);
        for (const [name, value] of restore) {
          const field = fields.find((candidate) => candidate.name === name);
          if (field) field.value = value;
        }
        if (restore.length > 0) setRestored(true);
      }
    }

    const save = () => {
      const draft = collectDraft(
        textFields(form).map((field) => [field.name, field.value] as const),
      );
      try {
        if (draft) local.setItem(draftKey, JSON.stringify(draft));
        else local.removeItem(draftKey);
      } catch {
        // Fullt lager e.l.: skjemaet virker fortsatt, bare uten utkast.
      }
    };
    const markSent = () => {
      save();
      session?.setItem(sentKey, "1");
    };
    form.addEventListener("input", save);
    form.addEventListener("submit", markSent);
    return () => {
      form.removeEventListener("input", save);
      form.removeEventListener("submit", markSent);
    };
  }, [formId, storageKey, saved]);

  if (!restored) return null;
  return (
    <p className="text-sm text-gray-700" role="status">
      Vi tok vare på det du skrev sist. Det er fylt inn igjen under.
    </p>
  );
}
