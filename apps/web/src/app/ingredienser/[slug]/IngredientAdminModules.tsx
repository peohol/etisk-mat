"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { IngredientCategory, WelfareSourceAnimal } from "@etisk-mat/domain";
import { INGREDIENT_CATEGORY_LABELS_NB } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { useActionLoading } from "@/components/NavigationLoader";
import {
  deleteIngredientDataBorrow,
  deleteIngredientWelfareSource,
  deleteUnusedIngredient,
  resetIngredientDisplay,
  saveIngredientDataBorrow,
  saveIngredientDisplay,
  saveIngredientWelfareSource,
} from "./admin-data-actions";

/*
 * Admin-moduler EMBEDDET på ingredienssiden (ADR 0152) – samme mønster som «fyll hull»-modulen:
 *  - Datalån: lån næringsinnhold/vekt fra en lignende ingrediens (anker #laan).
 *  - Kildedyr: velg hvilket dyr en animalsk ingrediens kommer fra (anker #kildedyr).
 *  - Ubrukt ingrediens: melding nederst + mulighet for å slette (kun databasens egne ingredienser).
 * Alle vises kun for admin (kalleren gater) og snakker dagligdags norsk.
 */

/** Dyre-etiketter på vanlig norsk (samme vokabular som dyrevelferdsvurderingene). */
export const ANIMAL_LABELS: Record<WelfareSourceAnimal, string> = {
  melkeku: "Melkeku (kumelk)",
  verpehøne: "Verpehøne (egg)",
  oppdrettslaks: "Oppdrettslaks",
  sau: "Sau",
  lam: "Lam",
  geit: "Geit",
  gris: "Gris (svin)",
  slaktekylling: "Slaktekylling",
  kalkun: "Kalkun",
  and: "And",
  storfe: "Storfe (kjøtt)",
  villfisk: "Villfanget fisk",
};

export interface LenderOption {
  id: string;
  name: string;
  hasNutrition: boolean;
  hasDensity: boolean;
}

export interface CurrentBorrowView {
  lenderName: string;
  borrowsNutrition: boolean;
  borrowsDensity: boolean;
  rationale?: string;
  /** Kommer lånet fra databasen (kan fjernes) eller er det innebygd (kan bare overstyres)? */
  fromDb: boolean;
}

const moduleStyle = {
  marginTop: 12,
  paddingTop: 12,
  borderTop: "1px solid var(--em-line)",
  display: "flex",
  flexDirection: "column" as const,
  gap: 8,
  scrollMarginTop: 90,
};

const inputStyle = {
  padding: "6px 9px",
  fontSize: 13.5,
  borderRadius: "var(--em-r)",
  border: "1px solid var(--em-line-strong)",
  background: "var(--em-bg)",
  color: "inherit",
};

/**
 * Visningsnavn + kategori-modulen (ADR 0152): en innholdsredaktør retter et upresist navn (f.eks.
 * «Melk, lettmelk 1,0 %» → «Lettmelk») eller en feil kategori direkte på siden. Endringen slår ut med
 * en gang på ingredienssiden og i ingrediensoversikten. Rører aldri lenken (URL-en) til ingrediensen.
 */
export function IngredientDisplayAdminModule({
  ingredientId,
  slug,
  currentName,
  currentCategory,
  hasOverride,
}: {
  ingredientId: string;
  slug: string;
  currentName: string;
  currentCategory: IngredientCategory;
  hasOverride: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Vis den delte lasteindikatoren mens navn/kategori lagres eller tilbakestilles (server + refresh).
  useActionLoading(pending);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(currentName);
  const [category, setCategory] = useState<IngredientCategory>(currentCategory);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) => {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) {
        setError(result.error ?? "Noe gikk galt.");
        return;
      }
      setMessage(done);
      setEditing(false);
      router.refresh();
    });
  };

  return (
    <section className="em-card em-card--pad emd-maincol" style={{ marginBottom: 22 }}>
      <div className="em-eyebrow">Admin: visningsnavn og kategori</div>

      {!editing ? (
        <>
          <p style={{ fontSize: 13.5, margin: "6px 0 0" }}>
            Navnet <strong>{currentName}</strong> vises i kategorien{" "}
            <strong>{INGREDIENT_CATEGORY_LABELS_NB[currentCategory]}</strong>.
            {hasOverride ? " (rettet av deg)" : ""}
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <button
              type="button"
              className="em-btn em-btn--primary em-btn--sm"
              disabled={pending}
              onClick={() => {
                setName(currentName);
                setCategory(currentCategory);
                setEditing(true);
              }}
            >
              Endre navn og kategori
            </button>
            {hasOverride ? (
              <button
                type="button"
                className="em-btn em-btn--ghost em-btn--sm"
                style={{ color: "var(--em-danger)" }}
                disabled={pending}
                onClick={() =>
                  run(
                    () => resetIngredientDisplay({ ingredientId, slug }),
                    "Tilbakestilt til det opprinnelige navnet og kategorien.",
                  )
                }
              >
                Tilbakestill til original
              </button>
            ) : null}
          </div>
        </>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 8 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            Visningsnavn
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="F.eks. «Lettmelk»"
              style={{ ...inputStyle, maxWidth: 360 }}
              aria-label="Visningsnavn"
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
            Kategori
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value as IngredientCategory)}
              style={{ ...inputStyle, maxWidth: 360 }}
              aria-label="Kategori"
            >
              {(
                Object.entries(INGREDIENT_CATEGORY_LABELS_NB) as [IngredientCategory, string][]
              ).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="em-btn em-btn--primary em-btn--sm"
              disabled={pending || name.trim().length === 0}
              onClick={() =>
                run(
                  () => saveIngredientDisplay({ ingredientId, slug, displayName: name, category }),
                  "Lagret – navnet og kategorien er oppdatert.",
                )
              }
            >
              {pending ? "Lagrer …" : "Lagre"}
            </button>
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              disabled={pending}
              onClick={() => setEditing(false)}
            >
              Avbryt
            </button>
          </div>
        </div>
      )}

      {error ? (
        <p role="alert" style={{ color: "var(--em-danger)", fontSize: 12.5, margin: "8px 0 0" }}>
          {error}
        </p>
      ) : null}
      {message ? (
        <p style={{ color: "var(--em-good)", fontSize: 12.5, margin: "8px 0 0" }}>{message}</p>
      ) : null}
    </section>
  );
}

/** Datalån-modulen: vises i kortene der data mangler ELLER der et lån allerede er aktivt. */
export function DataBorrowAdminModule({
  ingredientId,
  slug,
  lenders,
  current,
  missingNutrition,
  missingDensity,
}: {
  ingredientId: string;
  slug: string;
  lenders: LenderOption[];
  current: CurrentBorrowView | null;
  missingNutrition: boolean;
  missingDensity: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Vis den delte lasteindikatoren mens datalånet lagres eller fjernes (server + refresh).
  useActionLoading(pending);
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");
  const [lender, setLender] = useState<LenderOption | null>(null);
  const [borrowNutrition, setBorrowNutrition] = useState(missingNutrition);
  const [borrowDensity, setBorrowDensity] = useState(missingDensity);
  const [rationale, setRationale] = useState(current?.rationale ?? "");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return lenders
      .filter(
        (candidate) => candidate.id !== ingredientId && candidate.name.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [lenders, query, ingredientId]);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) => {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) {
        setError(result.error ?? "Noe gikk galt.");
        return;
      }
      setMessage(done);
      setEditing(false);
      router.refresh();
    });
  };

  return (
    <div id="laan" style={moduleStyle}>
      <div className="em-eyebrow">Admin: lån data fra en lignende ingrediens</div>

      {current && !editing ? (
        <>
          <p style={{ fontSize: 13.5, margin: 0 }}>
            Denne ingrediensen låner{" "}
            <strong>
              {[
                current.borrowsNutrition ? "næringsinnhold" : null,
                current.borrowsDensity ? "vekt (tetthet)" : null,
              ]
                .filter(Boolean)
                .join(" og ")}
            </strong>{" "}
            fra <strong>{current.lenderName}</strong>.
            {current.rationale ? ` Begrunnelse: «${current.rationale}»` : ""}
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              disabled={pending}
              onClick={() => setEditing(true)}
            >
              Endre lånet
            </button>
            {current.fromDb ? (
              <button
                type="button"
                className="em-btn em-btn--ghost em-btn--sm"
                style={{ color: "var(--em-danger)" }}
                disabled={pending}
                onClick={() =>
                  run(() => deleteIngredientDataBorrow({ ingredientId, slug }), "Lånet er fjernet.")
                }
              >
                Fjern lånet
              </button>
            ) : null}
          </div>
        </>
      ) : !editing ? (
        <>
          <p style={{ fontSize: 13.5, margin: 0 }}>
            {missingNutrition && missingDensity
              ? "Vi mangler både næringsinnhold og vektdata her."
              : missingNutrition
                ? "Vi mangler næringsinnhold her."
                : "Vi mangler vektdata (tetthet) her."}{" "}
            Du kan låne tallene fra en ingrediens som ligner (f.eks. limesaft ← sitronsaft). Lånet
            vises åpent på siden, med begrunnelsen din.
          </p>
          <button
            type="button"
            className="em-btn em-btn--primary em-btn--sm"
            style={{ alignSelf: "flex-start" }}
            onClick={() => setEditing(true)}
          >
            Velg ingrediens å låne fra
          </button>
        </>
      ) : null}

      {editing ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {lender ? (
            <p style={{ fontSize: 13.5, margin: 0 }}>
              Låner fra <strong>{lender.name}</strong>{" "}
              <button
                type="button"
                className="em-btn em-btn--ghost em-btn--sm"
                style={{ fontSize: 11.5 }}
                onClick={() => setLender(null)}
              >
                Velg en annen
              </button>
            </p>
          ) : (
            <div style={{ position: "relative", maxWidth: 320 }}>
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Søk etter ingrediens å låne fra …"
                style={{ ...inputStyle, width: "100%" }}
              />
              {hits.length > 0 ? (
                <div
                  style={{
                    position: "absolute",
                    zIndex: 20,
                    top: "100%",
                    left: 0,
                    right: 0,
                    marginTop: 3,
                    border: "1px solid var(--em-line-strong)",
                    borderRadius: "var(--em-r)",
                    background: "var(--em-bg)",
                    boxShadow: "0 8px 24px rgba(0,0,0,0.08)",
                    overflow: "hidden",
                  }}
                >
                  {hits.map((candidate) => (
                    <button
                      key={candidate.id}
                      type="button"
                      onClick={() => {
                        setLender(candidate);
                        setQuery("");
                        setBorrowNutrition(missingNutrition && candidate.hasNutrition);
                        setBorrowDensity(missingDensity && candidate.hasDensity);
                      }}
                      style={{
                        display: "block",
                        width: "100%",
                        textAlign: "left",
                        padding: "6px 9px",
                        fontSize: 13,
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                      }}
                    >
                      {candidate.name}
                      <span className="em-faint" style={{ fontSize: 11 }}>
                        {" "}
                        {candidate.hasNutrition && candidate.hasDensity
                          ? "(har næring og vekt)"
                          : candidate.hasNutrition
                            ? "(har næring)"
                            : candidate.hasDensity
                              ? "(har vekt)"
                              : ""}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          )}
          {lender ? (
            <>
              <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                <label
                  style={{ fontSize: 13, display: "inline-flex", gap: 6, alignItems: "center" }}
                >
                  <input
                    type="checkbox"
                    checked={borrowNutrition}
                    disabled={!lender.hasNutrition}
                    onChange={(event) => setBorrowNutrition(event.target.checked)}
                  />
                  Lån næringsinnhold
                  {!lender.hasNutrition ? (
                    <span className="em-faint">(har ikke næringsdata)</span>
                  ) : null}
                </label>
                <label
                  style={{ fontSize: 13, display: "inline-flex", gap: 6, alignItems: "center" }}
                >
                  <input
                    type="checkbox"
                    checked={borrowDensity}
                    disabled={!lender.hasDensity}
                    onChange={(event) => setBorrowDensity(event.target.checked)}
                  />
                  Lån vekt (tetthet)
                  {!lender.hasDensity ? (
                    <span className="em-faint">(har ikke vektdata)</span>
                  ) : null}
                </label>
              </div>
              <textarea
                value={rationale}
                onChange={(event) => setRationale(event.target.value)}
                rows={2}
                placeholder="Hvorfor er de to ingrediensene like nok? (kort begrunnelse)"
                style={{ ...inputStyle, resize: "vertical", maxWidth: 520 }}
              />
            </>
          ) : null}
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="em-btn em-btn--primary em-btn--sm"
              disabled={pending || !lender || (!borrowNutrition && !borrowDensity)}
              onClick={() =>
                lender &&
                run(
                  () =>
                    saveIngredientDataBorrow({
                      ingredientId,
                      slug,
                      lenderId: lender.id,
                      borrowNutrition,
                      borrowDensity,
                      rationale,
                    }),
                  "Lånet er lagret – tallene vises på siden med en gang.",
                )
              }
            >
              {pending ? "Lagrer …" : "Lagre lånet"}
            </button>
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              disabled={pending}
              onClick={() => setEditing(false)}
            >
              Avbryt
            </button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p role="alert" style={{ color: "var(--em-danger)", fontSize: 12.5, margin: 0 }}>
          {error}
        </p>
      ) : null}
      {message ? (
        <p style={{ color: "var(--em-good)", fontSize: 12.5, margin: 0 }}>{message}</p>
      ) : null}
    </div>
  );
}

/** Kildedyr-modulen: vises i dyrevelferds-kortet for animalske ingredienser. */
export function WelfareSourceAdminModule({
  ingredientId,
  slug,
  current,
  eligible,
  ineligibleReason,
}: {
  ingredientId: string;
  slug: string;
  current: { sourceAnimal: WelfareSourceAnimal; rationale: string; fromDb: boolean } | null;
  eligible: boolean;
  ineligibleReason?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Vis den delte lasteindikatoren mens kildedyret lagres eller fjernes (server + refresh).
  useActionLoading(pending);
  const [editing, setEditing] = useState(false);
  const [animal, setAnimal] = useState<string>(current?.sourceAnimal ?? "");
  const [rationale, setRationale] = useState(current?.rationale ?? "");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) => {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) {
        setError(result.error ?? "Noe gikk galt.");
        return;
      }
      setMessage(done);
      setEditing(false);
      router.refresh();
    });
  };

  return (
    <div id="kildedyr" style={moduleStyle}>
      <div className="em-eyebrow">Admin: hvilket dyr kommer ingrediensen fra?</div>

      {!eligible ? (
        <p className="em-faint" style={{ fontSize: 12.5, margin: 0 }}>
          {ineligibleReason ?? "Denne ingrediensen kan ikke få en dyrevelferdsvurdering her."}
        </p>
      ) : current && !editing ? (
        <>
          <p style={{ fontSize: 13.5, margin: 0 }}>
            Registrert som <strong>{ANIMAL_LABELS[current.sourceAnimal]}</strong>.
            {current.rationale ? ` Begrunnelse: «${current.rationale}»` : ""}
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              disabled={pending}
              onClick={() => setEditing(true)}
            >
              Endre
            </button>
            {current.fromDb ? (
              <button
                type="button"
                className="em-btn em-btn--ghost em-btn--sm"
                style={{ color: "var(--em-danger)" }}
                disabled={pending}
                onClick={() =>
                  run(
                    () => deleteIngredientWelfareSource({ ingredientId, slug }),
                    "Valget er fjernet.",
                  )
                }
              >
                Fjern
              </button>
            ) : null}
          </div>
        </>
      ) : !editing ? (
        <>
          <p style={{ fontSize: 13.5, margin: 0 }}>
            Når du velger hvilket dyr ingrediensen kommer fra, får den automatisk riktig
            dyrevelferdsvurdering.
          </p>
          <button
            type="button"
            className="em-btn em-btn--primary em-btn--sm"
            style={{ alignSelf: "flex-start" }}
            onClick={() => setEditing(true)}
          >
            Velg dyr
          </button>
        </>
      ) : null}

      {editing && eligible ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <select
            value={animal}
            onChange={(event) => setAnimal(event.target.value)}
            style={{ ...inputStyle, maxWidth: 280 }}
            aria-label="Velg dyr"
          >
            <option value="">Velg dyr …</option>
            {(Object.keys(ANIMAL_LABELS) as WelfareSourceAnimal[]).map((value) => (
              <option key={value} value={value}>
                {ANIMAL_LABELS[value]}
              </option>
            ))}
          </select>
          <textarea
            value={rationale}
            onChange={(event) => setRationale(event.target.value)}
            rows={2}
            placeholder="Kort begrunnelse (f.eks. «matfløte lages av kumelk»)"
            style={{ ...inputStyle, resize: "vertical", maxWidth: 520 }}
          />
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="em-btn em-btn--primary em-btn--sm"
              disabled={pending || !animal}
              onClick={() =>
                run(
                  () =>
                    saveIngredientWelfareSource({
                      ingredientId,
                      slug,
                      sourceAnimal: animal,
                      rationale,
                    }),
                  "Valget er lagret – dyrevelferdsvurderingen oppdateres med en gang.",
                )
              }
            >
              {pending ? "Lagrer …" : "Lagre"}
            </button>
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              disabled={pending}
              onClick={() => setEditing(false)}
            >
              Avbryt
            </button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p role="alert" style={{ color: "var(--em-danger)", fontSize: 12.5, margin: 0 }}>
          {error}
        </p>
      ) : null}
      {message ? (
        <p style={{ color: "var(--em-good)", fontSize: 12.5, margin: 0 }}>{message}</p>
      ) : null}
    </div>
  );
}

/**
 * «Ikke i bruk»-melding nederst på siden, med sletting. Ingen ingrediens er unntatt som «innebygd» –
 * men en ingrediens som fortsatt trengs et annet sted (en annen ingrediens' kildedata, eller en
 * oppskrift som venter på godkjenning) kan ikke slettes ennå (ADR 0167).
 */
export function UnusedIngredientAdminModule({
  ingredientId,
  name,
  deletable,
  dependentBorrowerCount = 0,
}: {
  ingredientId: string;
  name: string;
  deletable: boolean;
  /** Hvor mange andre ingredienser låner data herfra (ADR 0174) – styrer en advarsel før sletting. */
  dependentBorrowerCount?: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Vis den delte lasteindikatoren mens ingrediensen slettes (server + navigasjon).
  useActionLoading(pending);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const borrowerWarning =
    dependentBorrowerCount > 0
      ? dependentBorrowerCount === 1
        ? "Én annen ingrediens låner data herfra. Sletter du denne, mister den dataen og blir stående med et hull du fyller på vanlig måte under «Mangler»."
        : `${dependentBorrowerCount} andre ingredienser låner data herfra. Sletter du denne, mister de dataen og blir stående med hull du fyller på vanlig måte under «Mangler».`
      : null;

  return (
    <section
      className="em-card em-card--pad"
      style={{ marginTop: 28, background: "var(--em-danger-soft)" }}
    >
      <div className="em-eyebrow" style={{ color: "var(--em-danger)" }}>
        Admin: ikke i bruk
      </div>
      <p style={{ fontSize: 13.5, margin: "6px 0 10px" }}>
        <strong style={{ color: "var(--em-danger)" }}>
          {name} brukes ikke i noen oppskrifter.
        </strong>{" "}
        {deletable
          ? "Du kan slette den hvis den ikke skal brukes fremover."
          : "Den står i en oppskrift som venter på godkjenning, så den kan ikke slettes ennå."}
      </p>
      {deletable && borrowerWarning ? (
        <p
          style={{
            fontSize: 12.5,
            margin: "0 0 10px",
            padding: "8px 10px",
            borderRadius: "var(--em-r)",
            background: "var(--em-surface)",
            color: "var(--em-danger)",
          }}
        >
          {borrowerWarning}
        </p>
      ) : null}
      {deletable ? (
        confirming ? (
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: 12.5, color: "var(--em-danger)", fontWeight: 600 }}>
              Slette «{name}»? Du kan angre fra ingrediensoversikten.
            </span>
            <button
              type="button"
              className="em-btn em-btn--sm"
              style={{ background: "var(--em-danger)", color: "var(--em-surface)", border: "none" }}
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await deleteUnusedIngredient({ ingredientId });
                  if (!result.ok) {
                    setError(result.error);
                    setConfirming(false);
                    return;
                  }
                  router.push("/ingredienser");
                  router.refresh();
                })
              }
            >
              {pending ? "Sletter …" : "Ja, slett"}
            </button>
            <button
              type="button"
              className="em-btn em-btn--ghost em-btn--sm"
              disabled={pending}
              onClick={() => {
                setConfirming(false);
                setError(null);
              }}
            >
              Avbryt
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="em-btn em-btn--ghost em-btn--sm"
            style={{ color: "var(--em-danger)" }}
            onClick={() => setConfirming(true)}
          >
            <Icon name="close" size={12} /> Slett ingrediensen
          </button>
        )
      ) : null}
      {error ? (
        <p role="alert" style={{ color: "var(--em-danger)", fontSize: 12.5, marginBottom: 0 }}>
          {error}
        </p>
      ) : null}
    </section>
  );
}
