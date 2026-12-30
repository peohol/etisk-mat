"use client";

import { useRef, useState } from "react";
import { setupName, type Setup } from "./presets";
import { decodeSetups, describeSetup, MAX_NAME, shareUrl } from "./share";
import type { Saved, SavedSetups } from "./store";
import styles from "./workshop.module.css";

const NOT_STORED = "Nettleseren lar oss ikke lagre her. Kopier koden i stedet.";

/** Lagrede oppsett, deling, henting og nullstilling. */
export function Library({
  setup,
  saved,
  onChange,
  onCompare,
  onResetAll,
}: {
  setup: Setup;
  saved: SavedSetups;
  onChange: (setup: Setup) => void;
  onCompare: (setup: Setup) => void;
  onResetAll: () => void;
}) {
  const [resetting, setResetting] = useState(false);
  return (
    <>
      <Share setup={setup} />
      <Keep setup={setup} saved={saved} onChange={onChange} onCompare={onCompare} />
      <Import saved={saved} onChange={onChange} />
      <section className={styles.block}>
        <h3>Begynn på nytt</h3>
        <p className={styles.hint}>
          Setter alle valgene tilbake til slik verkstedet var første gang. Lagrede oppsett blir
          værende.
        </p>
        <button
          type="button"
          onClick={() => {
            if (resetting) onResetAll();
            setResetting(!resetting);
          }}
          onBlur={() => setResetting(false)}
        >
          {resetting ? "Ja, nullstill alt" : "Nullstill alt"}
        </button>
      </section>
    </>
  );
}

function download(name: string, text: string) {
  const file = name.toLowerCase().replace(/[^a-zæøå0-9]+/g, "-");
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  Object.assign(document.createElement("a"), {
    href: url,
    download: `materialer-${file}.txt`,
  }).click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Share({ setup }: { setup: Setup }) {
  const [message, setMessage] = useState("");
  const [manualCopy, setManualCopy] = useState<string | null>(null);
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setManualCopy(null);
      setMessage(done);
    } catch {
      setManualCopy(text);
      setMessage("Nettleseren lot oss ikke kopiere. Merk teksten under og kopier den selv.");
    }
  };
  return (
    <section className={styles.block}>
      <h3>Send valget ditt</h3>
      <button
        type="button"
        className={styles.primary}
        onClick={() => copy(describeSetup(setup), "Kopiert. Lim det inn i tråden til Claude.")}
      >
        Kopier valget til Claude
      </button>
      <div className={styles.buttonRow}>
        <button
          type="button"
          onClick={() => copy(shareUrl(setup, window.location.origin), "Lenken er kopiert.")}
        >
          Kopier lenke
        </button>
        <button
          type="button"
          onClick={() => {
            download(setupName(setup), describeSetup(setup));
            setMessage("Fila er lastet ned.");
          }}
        >
          Last ned fil
        </button>
      </div>
      <p role="status">{message}</p>
      {manualCopy ? (
        <textarea
          readOnly
          value={manualCopy}
          aria-label="Tekst å kopiere"
          onFocus={(event) => event.target.select()}
        />
      ) : null}
    </section>
  );
}

function Keep({
  setup,
  saved: { saved, save, add, rename, remove },
  onChange,
  onCompare,
}: {
  setup: Setup;
  saved: SavedSetups;
  onChange: (setup: Setup) => void;
  onCompare: (setup: Setup) => void;
}) {
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const trimmed = name.trim();
  const replaces = saved.some((item) => item.setup.name === trimmed);
  return (
    <section className={styles.block}>
      <h3>Lagrede oppsett</h3>
      <form
        className={styles.saveRow}
        onSubmit={(event) => {
          event.preventDefault();
          if (!trimmed) return;
          const stored = save(trimmed, setup);
          onChange({ ...setup, name: trimmed });
          setMessage(stored ? `«${trimmed}» er lagret.` : NOT_STORED);
          setName("");
        }}
      >
        <input
          value={name}
          maxLength={MAX_NAME}
          onChange={(event) => setName(event.target.value)}
          placeholder={`Navn på «${setupName(setup)}»`}
          aria-label="Navn på oppsettet"
        />
        <button type="submit" disabled={!trimmed}>
          {replaces ? "Erstatt" : "Lagre"}
        </button>
      </form>
      <p role="status">{message}</p>
      {saved.length > 0 ? (
        <>
          <ul className={styles.favorites}>
            {saved.map((item) => (
              <SavedRow
                key={item.id}
                item={item}
                onShow={() => onChange(item.setup)}
                onCompare={() => onCompare(item.setup)}
                onDuplicate={() => {
                  add([item.setup]);
                  setMessage(`Laget en kopi av «${item.setup.name}».`);
                }}
                onRename={(next) => rename(item.id, next)}
                onRemove={() => {
                  remove(item.id);
                  setMessage(`«${item.setup.name}» er slettet.`);
                }}
              />
            ))}
          </ul>
          <button
            type="button"
            className={styles.quiet}
            onClick={() =>
              download("alle", saved.map((item) => describeSetup(item.setup)).join("\n\n"))
            }
          >
            Last ned alle oppsettene
          </button>
        </>
      ) : null}
    </section>
  );
}

function SavedRow({
  item: {
    setup: { name },
  },
  onShow,
  onCompare,
  onDuplicate,
  onRename,
  onRemove,
}: {
  item: Saved;
  onShow: () => void;
  onCompare: () => void;
  onDuplicate: () => void;
  onRename: (name: string) => void;
  onRemove: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  if (draft !== null) {
    return (
      <li>
        <form
          className={styles.saveRow}
          onSubmit={(event) => {
            event.preventDefault();
            if (draft.trim()) onRename(draft.trim());
            setDraft(null);
          }}
        >
          <input
            autoFocus
            value={draft}
            maxLength={MAX_NAME}
            aria-label={`Nytt navn på ${name}`}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button type="submit" disabled={!draft.trim()}>
            Lagre
          </button>
        </form>
      </li>
    );
  }
  return (
    <li>
      <button type="button" className={styles.favoriteName} onClick={onShow}>
        {name}
      </button>
      <div className={styles.links}>
        <button type="button" onClick={onCompare}>
          Sammenlign
        </button>
        <button type="button" onClick={onDuplicate}>
          Dupliser
        </button>
        <button type="button" onClick={() => setDraft(name)}>
          Endre navn
        </button>
        <button
          type="button"
          onClick={() => (removing ? onRemove() : setRemoving(true))}
          onBlur={() => setRemoving(false)}
        >
          {removing ? "Slett for godt" : "Slett"}
        </button>
      </div>
    </li>
  );
}

function Import({
  saved: { add },
  onChange,
}: {
  saved: SavedSetups;
  onChange: (setup: Setup) => void;
}) {
  const [pasted, setPasted] = useState("");
  const [message, setMessage] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const open = (text: string) => {
    const found = decodeSetups(text);
    const [first] = found;
    if (!first) {
      setMessage("Fant ikke noe oppsett der. Lim inn hele koden eller lenken.");
      return;
    }
    onChange(first);
    setPasted("");
    if (found.length === 1) setMessage(`Åpnet «${setupName(first)}».`);
    else setMessage(add(found) ? `La til ${found.length} oppsett.` : NOT_STORED);
  };
  return (
    <section className={styles.block}>
      <h3>Hent inn et oppsett</h3>
      <textarea
        value={pasted}
        onChange={(event) => setPasted(event.target.value)}
        placeholder="Lim inn kode, lenke eller hele teksten"
        aria-label="Kode eller lenke"
      />
      <div className={styles.buttonRow}>
        <button type="button" disabled={!pasted.trim()} onClick={() => open(pasted)}>
          Åpne
        </button>
        <button type="button" onClick={() => fileRef.current?.click()}>
          Velg fil
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".txt,text/plain"
        hidden
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) open(await file.text());
        }}
      />
      <p role="status">{message}</p>
    </section>
  );
}
