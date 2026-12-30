"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { saveFamily, saveIllustration } from "./download";
import { Pick, optionsOf } from "./controls";
import {
  FAMILIES,
  FAMILY_IDS,
  isWide,
  MOTIF_IDS,
  MOTIFS,
  motifsIn,
  ratioOf,
  type FamilyId,
  type MotifId,
} from "./drawings";
import { Illustration } from "./Illustration";
import { canMove, prefersStill } from "./motion";
import type { Look } from "./settings";
import { BACKGROUNDS, type GalleryState, type Stars } from "./store";
import styles from "./workshop.module.css";

interface Item {
  family: FamilyId;
  motif: MotifId;
}
const starId = ({ family, motif }: Item) => `${family}/${motif}`;
const FILTER = { all: "Alle retninger", ...labelsOf(FAMILY_IDS) };
function labelsOf(ids: readonly FamilyId[]) {
  return Object.fromEntries(
    ids.map((id) => [id, `${FAMILIES[id].mark} ${FAMILIES[id].label}`]),
  ) as Record<FamilyId, string>;
}

export function Gallery({
  state,
  look,
  stars,
  onChange,
  onUse,
}: {
  state: GalleryState;
  /** Fargene og streken som er valgt for hele familien. */
  look: Look;
  stars: Stars;
  onChange: (state: Partial<GalleryState>) => void;
  /** Viser tegningen på stedet i appen den er laget for. */
  onUse: (item: Item) => void;
}) {
  const [open, setOpen] = useState<Item | null>(null);
  const items = FAMILY_IDS.flatMap((family) =>
    motifsIn(family).map((motif): Item => ({ family, motif })),
  ).filter(
    (item) =>
      (state.family === "all" || item.family === state.family) &&
      (state.motif === "all" || item.motif === state.motif) &&
      (!state.starred || stars.stars.includes(starId(item))),
  );
  const groups =
    state.by === "family"
      ? FAMILY_IDS.map((id) => ({
          id,
          title: FILTER[id],
          text: FAMILIES[id].idea,
          family: id,
          items: items.filter(({ family }) => family === id),
        }))
      : MOTIF_IDS.map((id) => ({
          id,
          title: MOTIFS[id].label,
          text: "",
          family: null,
          items: items.filter(({ motif }) => motif === id),
        }));
  const background = BACKGROUNDS[state.background].color;

  return (
    <div className={styles.gallery}>
      <div className={styles.tools}>
        <Pick
          label="Retning"
          value={state.family}
          options={optionsOf(FILTER)}
          onChange={(family) => onChange({ family })}
        />
        <Pick
          label="Motiv"
          value={state.motif}
          options={[{ id: "all" as const, label: "Alle motiver" }, ...optionsOf(MOTIFS)]}
          onChange={(motif) => onChange({ motif })}
        />
        <Pick
          label="Rekkefølge"
          value={state.by}
          options={optionsOf({ family: "Én retning om gangen", motif: "Samme motiv sammen" })}
          onChange={(by) => onChange({ by })}
        />
        <Pick
          label="Bakgrunn"
          value={state.background}
          options={optionsOf(BACKGROUNDS)}
          onChange={(next) => onChange({ background: next })}
        />
        <label className={styles.sizer}>
          Størrelse
          <input
            type="range"
            min={48}
            max={360}
            step={4}
            value={state.size}
            aria-valuetext={`${state.size} piksler høy`}
            onChange={(event) => onChange({ size: Number(event.target.value) })}
          />
        </label>
        <button
          type="button"
          aria-pressed={state.gray}
          onClick={() => onChange({ gray: !state.gray })}
        >
          Gråtoner
        </button>
        <button
          type="button"
          aria-pressed={state.starred}
          onClick={() => onChange({ starred: !state.starred })}
        >
          ★ Mine ({stars.stars.length})
        </button>
      </div>
      <div
        className={styles.wall}
        data-dark={state.background === "skog"}
        data-gray={state.gray}
        style={{ background, "--column": `${state.size * ratioOf("pot")}px` } as CSSProperties}
      >
        {groups.map(({ id, title, text, family, items: shown }) =>
          shown.length === 0 ? null : (
            <section key={id} aria-label={title}>
              <header>
                <h2>{title}</h2>
                {text ? <p>{text}</p> : null}
                {family ? (
                  <button
                    type="button"
                    onClick={() =>
                      saveFamily(
                        { ...look, family },
                        shown.map(({ motif }) => motif),
                      )
                    }
                  >
                    Last ned {shown.length === 1 ? "den" : `disse ${shown.length}`} (ZIP)
                  </button>
                ) : null}
              </header>
              <ul>
                {shown.map((item) => {
                  const name = `${MOTIFS[item.motif].label}, ${FILTER[item.family]}`;
                  const starred = stars.stars.includes(starId(item));
                  return (
                    <li
                      key={starId(item)}
                      data-wide={isWide(item.motif)}
                      style={{ "--cell": `${state.size * ratioOf(item.motif)}px` } as CSSProperties}
                    >
                      <button
                        type="button"
                        className={styles.open}
                        aria-label={`Vis større: ${name}`}
                        onClick={() => setOpen(item)}
                      >
                        <Illustration
                          motif={item.motif}
                          style={{ ...look, family: item.family }}
                          css={{ height: state.size, width: "auto" }}
                        />
                      </button>
                      <span>
                        {state.by === "family" ? MOTIFS[item.motif].label : FILTER[item.family]}
                        <button
                          type="button"
                          className={styles.star}
                          aria-pressed={starred}
                          aria-label={`Merk som favoritt: ${name}`}
                          onClick={() => stars.toggle(starId(item))}
                        >
                          {starred ? "★" : "☆"}
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ),
        )}
        {items.length === 0 ? (
          <p>
            {state.starred
              ? "Ingen favoritter her ennå. Trykk på stjernen ved en illustrasjon for å samle den her."
              : "Denne kombinasjonen er ikke tegnet. Årstidene finnes i A og D."}
          </p>
        ) : null}
      </div>
      {open ? (
        <Enlarged
          item={open}
          items={items}
          look={look}
          background={background}
          gray={state.gray}
          stars={stars}
          onShow={setOpen}
          onUse={onUse}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
}

/** Størrelsene tegningene får i appen, så man ser om de tåler det. */
const REAL_SIZES = [56, 96, 144];

function Enlarged({
  item,
  items,
  look,
  background,
  gray,
  stars,
  onShow,
  onUse,
  onClose,
}: {
  item: Item;
  items: readonly Item[];
  look: Look;
  background: string;
  gray: boolean;
  stars: Stars;
  onShow: (item: Item) => void;
  onUse: (item: Item) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [replay, setReplay] = useState(0);
  const { family, motif } = item;
  const style = { ...look, family };
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  const step = (by: number) => {
    const at = items.findIndex((other) => starId(other) === starId(item));
    const next = items[(at + by + items.length) % items.length];
    if (next) onShow(next);
  };
  const starred = stars.stars.includes(starId(item));
  return (
    <dialog
      ref={ref}
      className={styles.enlarged}
      aria-label={`${MOTIFS[motif].label}, ${FILTER[family]}`}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") step(1);
        if (event.key === "ArrowLeft") step(-1);
      }}
    >
      <header>
        <h2>
          {MOTIFS[motif].label} <span>{FILTER[family]}</span>
        </h2>
        <button type="button" onClick={onClose}>
          Lukk
        </button>
      </header>
      <div className={styles.big} data-gray={gray} style={{ background }}>
        <Illustration
          key={starId(item)}
          motif={motif}
          style={style}
          moving={replay > 0}
          replay={replay}
        />
      </div>
      <div className={styles.sizes} data-gray={gray} style={{ background }}>
        {REAL_SIZES.map((height) => (
          <Illustration key={height} motif={motif} style={style} css={{ height, width: "auto" }} />
        ))}
      </div>
      <div className={styles.siblings} role="group" aria-label="Samme motiv i de andre retningene">
        {FAMILY_IDS.filter((id) => motifsIn(id).includes(motif)).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === family}
            aria-label={FILTER[id]}
            title={FILTER[id]}
            onClick={() => onShow({ family: id, motif })}
          >
            <Illustration motif={motif} style={{ ...look, family: id }} />
            {FAMILIES[id].mark}
          </button>
        ))}
      </div>
      <footer>
        <button type="button" onClick={() => step(-1)} aria-label="Forrige illustrasjon">
          ←
        </button>
        <button type="button" onClick={() => step(1)} aria-label="Neste illustrasjon">
          →
        </button>
        <button type="button" aria-pressed={starred} onClick={() => stars.toggle(starId(item))}>
          {starred ? "★ Favoritt" : "☆ Favoritt"}
        </button>
        {canMove(motif) ? (
          <button type="button" disabled={prefersStill()} onClick={() => setReplay(replay + 1)}>
            Spill av bevegelsen
          </button>
        ) : null}
        <button type="button" onClick={() => saveIllustration(style, motif)}>
          Last ned SVG
        </button>
        <button type="button" className={styles.primary} onClick={() => onUse(item)}>
          Vis i appen
        </button>
      </footer>
    </dialog>
  );
}
