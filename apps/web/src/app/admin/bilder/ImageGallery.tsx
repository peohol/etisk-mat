"use client";

import { useState } from "react";
import Link from "next/link";
import { IMAGE_ALT_TEXT_MAX, IMAGE_DECISION_NOTE_MAX, ImageAltText } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { useActionLoading } from "@/components/NavigationLoader";
import type { ImageCandidateCard } from "@/data/image-candidates-admin";
import { refreshAdminTaskCounts } from "@/lib/admin-task-counts";
import { useUnsavedChangesWarning } from "@/lib/form-draft/use-unsaved-changes-warning";
import { approveImages, rejectImage } from "./actions";
import { defaultSelection, toggleSelection } from "./selection";

const bilder = (count: number) => (count === 1 ? "bilde" : "bilder");

/** Bildeforslagene med avkryssing, så mange kan godkjennes i ett trykk (#812). */
export function ImageGallery({ cards }: { cards: ImageCandidateCard[] }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => defaultSelection(cards));
  const [altTexts, setAltTexts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [approvedCount, setApprovedCount] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useActionLoading(busy);
  useUnsavedChangesWarning(
    cards.some((card) => altTexts[card.id] !== undefined && altTexts[card.id] !== card.altText),
  );

  // Et avgjort forslag forsvinner fra `cards`; det skal ikke telles med selv om det var valgt.
  const chosen = cards.filter((card) => selected.has(card.id));
  const altTextOf = (card: ImageCandidateCard) => altTexts[card.id] ?? card.altText;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setFailure(null);
    setApprovedCount(0);
    setErrors({});
    try {
      await action();
    } catch {
      setFailure("Fikk ikke svar fra serveren. Last siden på nytt for å se hva som ble lagret.");
    } finally {
      setBusy(false);
    }
    void refreshAdminTaskCounts();
  }

  const approve = () =>
    run(async () => {
      const result = await approveImages(
        chosen.map((card) => ({
          id: card.id,
          altText: altTextOf(card),
          currentPath: card.current?.storagePath ?? null,
        })),
      );
      setErrors(result.errors);
      setApprovedCount(result.approvedIds.length);
    });

  const reject = (id: string, note: string) =>
    run(async () => {
      const result = await rejectImage(id, note);
      if (!result.ok) setErrors({ [id]: result.error });
    });

  const errorCount = Object.keys(errors).length;
  const invalid = chosen.some((card) => !ImageAltText.safeParse(altTextOf(card)).success);
  const messages = [
    approvedCount > 0 && `${approvedCount} ${bilder(approvedCount)} er godkjent og i bruk.`,
    errorCount > 0 &&
      `${errorCount} ${bilder(errorCount)} ble ikke behandlet. Grunnen står under bildet.`,
    failure,
    invalid && "Et valgt bilde har for kort beskrivelse.",
  ].filter((message): message is string => Boolean(message));

  return (
    <>
      <ul className="em-imagegrid">
        {cards.map((card) => (
          <CandidateItem
            key={card.id}
            card={card}
            selected={selected.has(card.id)}
            alternatives={cards.filter((other) => other.subjectKey === card.subjectKey).length - 1}
            altText={altTextOf(card)}
            error={errors[card.id]}
            busy={busy}
            onToggle={() => setSelected((current) => toggleSelection(current, card, cards))}
            onAltText={(value) => setAltTexts((current) => ({ ...current, [card.id]: value }))}
            onReject={(note) => reject(card.id, note)}
          />
        ))}
      </ul>

      {/* Knappen og svaret følger med på skjermen, så resultatet synes uansett hvor langt ned man er. */}
      <div className="em-imagebar" hidden={cards.length === 0 && messages.length === 0}>
        {cards.length > 0 ? (
          <button
            type="button"
            className="em-btn em-btn--primary"
            disabled={busy || chosen.length === 0 || invalid}
            onClick={approve}
          >
            {busy
              ? "Lagrer …"
              : chosen.length === 0
                ? "Ingen bilder er valgt"
                : `Godkjenn ${chosen.length} ${bilder(chosen.length)}`}
          </button>
        ) : null}
        <div role="status">
          {messages.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </div>
      </div>
    </>
  );
}

function CandidateItem({
  card,
  selected,
  alternatives,
  altText,
  error,
  busy,
  onToggle,
  onAltText,
  onReject,
}: {
  card: ImageCandidateCard;
  selected: boolean;
  alternatives: number;
  altText: string;
  error: string | undefined;
  busy: boolean;
  onToggle: () => void;
  onAltText: (value: string) => void;
  onReject: (note: string) => void;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");

  return (
    <li className="em-imagecard" data-selected={selected}>
      <label className="em-imagecard__pick">
        <input
          type="checkbox"
          checked={selected}
          disabled={busy}
          onChange={onToggle}
          aria-label={`Velg bildet av ${card.name}`}
        />
        <span className="em-imagecard__photo">
          {card.previewUrl ? (
            // Privat, signert lenke med kort levetid: skal ikke innom bildeoptimaliseringen.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={card.previewUrl}
              alt={card.altText}
              width={card.width}
              height={card.height}
              loading="lazy"
            />
          ) : (
            <span>Bildet kunne ikke vises. Last siden på nytt.</span>
          )}
        </span>
        <span className="em-imagecard__check">
          {selected ? <Icon name="check" size={18} /> : null}
        </span>
      </label>

      <div className="em-imagecard__body">
        <h3>
          {card.href ? (
            <Link href={card.href} className="em-link">
              {card.name}
            </Link>
          ) : (
            card.name
          )}
          {card.type === "recipe" ? <small>oppskrift</small> : null}
        </h3>

        {card.current ? (
          <div className="em-imagecard__current">
            {card.current.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={card.current.url} alt={`Bildet av ${card.name} som er i bruk nå`} />
            ) : null}
            <p>Har alt et bilde. Godkjenner du dette, blir det gamle borte.</p>
          </div>
        ) : null}
        {alternatives > 0 ? (
          <p>
            {alternatives === 1 ? "Ett forslag til" : `${alternatives} forslag til`} av {card.name}.
            Velg det beste, så forkastes resten.
          </p>
        ) : null}

        <label className="em-field">
          Beskrivelse for dem som ikke ser bildet
          <textarea
            className="em-input"
            rows={2}
            value={altText}
            maxLength={IMAGE_ALT_TEXT_MAX}
            disabled={busy}
            onChange={(event) => onAltText(event.target.value)}
          />
        </label>
        {error ? (
          <p className="em-formerror" role="alert">
            {error}
          </p>
        ) : null}

        {rejecting ? (
          <form
            className="em-imagecard__reject"
            onSubmit={(event) => {
              event.preventDefault();
              onReject(note);
            }}
          >
            <label className="em-field">
              Hva bør bli annerledes? (valgfritt)
              <textarea
                className="em-input"
                rows={2}
                value={note}
                maxLength={IMAGE_DECISION_NOTE_MAX}
                disabled={busy}
                autoFocus
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
            <div className="em-imagecard__buttons">
              <button type="submit" className="em-btn em-btn--ghost em-btn--sm" disabled={busy}>
                Forkast bildet
              </button>
              <button
                type="button"
                className="em-btn em-btn--sm"
                disabled={busy}
                onClick={() => setRejecting(false)}
              >
                Avbryt
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            className="em-btn em-btn--ghost em-btn--sm em-imagecard__rejectopen"
            disabled={busy}
            onClick={() => setRejecting(true)}
          >
            Forkast
          </button>
        )}
      </div>
    </li>
  );
}
