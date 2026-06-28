/* Etisk Mat — desktop del 3: Veiledet matlaging («presentasjonsmodus»).
   Designet i Etisk Mat-systemet (leire/serif), men oppførselen er en tro port av
   apps/web .../cook/CookingMode.tsx + packages/scoring/guidedSteps.ts:
   deterministisk steg-bygging, mise en place-avkryssing med auto-fremrykk,
   parallelle timere (veggklokke + pip), tastaturnavigasjon, lagret framdrift
   (localStorage), skjerm-våken (wake lock), opplesing (TTS) og avslutnings-hilsen. */
(function () {
  const { Icon, EM, Chip } = window;

  // ── Norske etiketter + visuell tone per steg-type ─────────────────────────
  const KIND = {
    preheat: { label: "Forvarming", chip: "accent" },
    gather_ingredients: { label: "Finn frem", chip: "data" },
    gather_equipment: { label: "Utstyr", chip: "data" },
    prep: { label: "Klargjøring", chip: "neutral" },
    measure: { label: "Oppmåling", chip: "neutral" },
    combine: { label: "Blanding", chip: "neutral" },
    cook: { label: "Steking", chip: "accent" },
    bake: { label: "Steking i ovn", chip: "accent" },
    wait: { label: "Venting", chip: "neutral" },
    rest: { label: "Hviling", chip: "neutral" },
    serve: { label: "Servering", chip: "good" },
    note: { label: "Merknad", chip: "neutral" },
  };

  const BLESSING = "Måtte denne maten gi deg energi til å gjøre noe godt for andre og deg selv🙏";

  // ── Små hjelpere ──────────────────────────────────────────────────────────
  const lowerFirst = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
  function fmtClock(seconds) {
    const safe = Math.max(0, seconds);
    return Math.floor(safe / 60) + ":" + String(safe % 60).padStart(2, "0");
  }
  function stepPreview(step) {
    if (!step) return "";
    if (step.kind === "gather_ingredients") return "Finn frem ingrediensene";
    const text = step.text.trim();
    return text.length <= 70 ? text : text.slice(0, 69).trimEnd() + "…";
  }

  // ── Tale (best-effort; stille degradering uten tale-API) ──────────────────
  function speakText(text) {
    try {
      const synth = window.speechSynthesis;
      if (!synth) return;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "nb-NO";
      synth.speak(u);
    } catch (e) {
      /* tale ikke tilgjengelig */
    }
  }
  function cancelSpeech() {
    try {
      window.speechSynthesis && window.speechSynthesis.cancel();
    } catch (e) {}
  }

  // ── Kort pip når en timer er ferdig ──────────────────────────────────────
  function beep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      osc.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
      osc.onended = () => ctx.close();
    } catch (e) {
      /* ingen lyd tilgjengelig */
    }
  }

  // ── Deterministisk steg-bygging (port av packages/scoring/guidedSteps.ts) ──
  function matchDuration(text, alt) {
    const m = text.match(new RegExp("(?<![\\d.,])(\\d+(?:[.,]\\d+)?)\\s*(?:" + alt + ")\\b", "i"));
    if (!m) return undefined;
    const v = parseFloat(m[1].replace(",", "."));
    return isFinite(v) && v > 0 ? v : undefined;
  }
  function detectTimer(text) {
    const min = matchDuration(text, "minutter|minutt|min");
    if (min !== undefined)
      return { durationSeconds: Math.round(min * 60), label: shortLabel(text) };
    const hr = matchDuration(text, "timer|time");
    if (hr !== undefined)
      return { durationSeconds: Math.round(hr * 3600), label: shortLabel(text) };
    return undefined;
  }
  function shortLabel(text) {
    const t = text.trim().replace(/\s+/g, " ");
    return t.length <= 40 ? t.replace(/\.$/, "") : t.slice(0, 39).trimEnd() + "…";
  }
  function detectKind(text) {
    const t = text.toLowerCase();
    if (/forvarm|sett ovnen på|varm ovnen/.test(t)) return "preheat";
    if (/\bovn|grader|°c|gratiner/.test(t)) return "bake";
    if (/mål opp|vei opp|veie? /.test(t)) return "measure";
    if (/hakk|kutt|skjær|skrell|\briv\b|del opp|terning|finhakk/.test(t)) return "prep";
    if (/stek|surr|brun|fres/.test(t)) return "cook";
    if (/\bkok|småkok|trekk|sammen?kok/.test(t)) return "cook";
    if (/hvile|la stå|sett til side|avkjøl/.test(t)) return "rest";
    if (/server|anrett|pynt/.test(t)) return "serve";
    if (/visp|bland|rør|tilsett|ha i|hell|vend inn/.test(t)) return "combine";
    return "note";
  }
  function buildGuidedSteps(recipe) {
    const steps = [];
    let order = 0;
    if (recipe.ingredients.length > 0) {
      const parts = recipe.ingredients.map((l) => {
        const ing = EM.ingredientById[l.ingredientId] || { name: l.ingredientId };
        return (
          l.displayQuantity +
          " " +
          l.displayUnit +
          " " +
          ing.name +
          (l.note ? " (" + l.note + ")" : "")
        );
      });
      steps.push({
        id: recipe.id + "-step-" + order,
        order,
        kind: "gather_ingredients",
        text: "Finn frem følgende: " + parts.join(", ") + ".",
        equipment: [],
        timer: null,
        sensoryCue: null,
      });
      order += 1;
    }
    recipe.steps.forEach((text) => {
      steps.push({
        id: recipe.id + "-step-" + order,
        order,
        kind: detectKind(text),
        text,
        equipment: [],
        timer: detectTimer(text) || null,
        sensoryCue: null,
      });
      order += 1;
    });
    return steps;
  }
  // Mise en place gruppert etter ingredienskategori (alt av samme slag samlet).
  function buildGatherGroups(recipe) {
    const by = new Map();
    recipe.ingredients.forEach((l, position) => {
      const ing = EM.ingredientById[l.ingredientId];
      const category = ing ? ing.category : "annet";
      const name = ing ? ing.name : l.ingredientId;
      const quantity =
        l.displayQuantity + " " + l.displayUnit + (l.note ? " (" + l.note + ")" : "");
      const items = by.get(category) || [];
      items.push({ position, name, quantity });
      by.set(category, items);
    });
    return [...by.entries()]
      .map(([category, items]) => ({
        categoryLabel: EM.CATEGORY_LABELS[category] || "Annet",
        items: items.slice().sort((a, b) => a.name.localeCompare(b.name, "nb")),
      }))
      .sort((a, b) => a.categoryLabel.localeCompare(b.categoryLabel, "nb"));
  }

  // ── Veiledet matlaging ────────────────────────────────────────────────────
  // Skall-agnostisk: brukes både i desktop (DesktopApp) og mobil (EtiskApp).
  //   onExit            – «Avslutt veiledning» (desktop: tilbake til oppskrift; mobil: pop)
  //   onFinishNavigate  – etter avslutnings-hilsen (begge: til oppskriftslisten)
  //   mobile            – kompakt, telefon-innrammet variant
  function CookMode({ recipeId, onExit, onFinishNavigate, mobile }) {
    const recipe = EM.recipes.find((r) => r.id === recipeId) || EM.recipes[0];
    const steps = React.useMemo(() => buildGuidedSteps(recipe), [recipe.id]);
    const gatherGroups = React.useMemo(() => buildGatherGroups(recipe), [recipe.id]);
    const storageKey = "etisk-mat:cook:" + recipe.slug;

    const [current, setCurrent] = React.useState(0);
    const [timers, setTimers] = React.useState([]);
    const [gathered, setGathered] = React.useState(() => new Set());
    const [completed, setCompleted] = React.useState(() => new Set());
    const [finished, setFinished] = React.useState(false);
    const [readAloud, setReadAloud] = React.useState(false);
    const [hydrated, setHydrated] = React.useState(false);
    const counter = React.useRef(0);
    const didAutoAdvance = React.useRef(false);

    const totalGather = React.useMemo(
      () => gatherGroups.reduce((sum, g) => sum + g.items.length, 0),
      [gatherGroups],
    );
    const lastIndex = steps.length - 1;
    const step = steps[current];

    // Hent lagret framdrift ved oppstart.
    React.useEffect(() => {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (raw) {
          const saved = JSON.parse(raw);
          const maxIndex = steps.length - 1;
          if (typeof saved.current === "number") {
            setCurrent(Math.min(Math.max(0, saved.current), maxIndex));
            if (saved.current > 0) didAutoAdvance.current = true;
          }
          if (Array.isArray(saved.gathered)) setGathered(new Set(saved.gathered));
          if (Array.isArray(saved.completed)) setCompleted(new Set(saved.completed));
        }
      } catch (e) {
        /* ignorer */
      }
      setHydrated(true);
    }, [storageKey, steps.length]);

    // Lagre framdrift (etter hydrering, ikke etter fullføring).
    React.useEffect(() => {
      if (!hydrated || finished) return;
      try {
        window.localStorage.setItem(
          storageKey,
          JSON.stringify({
            current,
            gathered: [...gathered],
            completed: [...completed],
          }),
        );
      } catch (e) {
        /* ignorer */
      }
    }, [hydrated, finished, current, gathered, completed, storageKey]);

    const goPrev = React.useCallback(() => setCurrent((i) => Math.max(0, i - 1)), []);
    const goNext = React.useCallback(() => {
      setCompleted((prev) => {
        const n = new Set(prev);
        n.add(current);
        return n;
      });
      if (current >= steps.length - 1) setFinished(true);
      else setCurrent(current + 1);
    }, [current, steps.length]);

    const resetProgress = React.useCallback(() => {
      setCurrent(0);
      setGathered(new Set());
      setCompleted(new Set());
      didAutoAdvance.current = false;
      try {
        window.localStorage.removeItem(storageKey);
      } catch (e) {}
    }, [storageKey]);

    // Nedtelling fra veggklokken (tar igjen ved bakgrunns-strupning).
    React.useEffect(() => {
      const id = window.setInterval(() => {
        setTimers((prev) => {
          let anyDone = false;
          const next = prev.map((timer) => {
            if (timer.done) return timer;
            const remaining = Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
            if (remaining <= 0) {
              anyDone = true;
              return { ...timer, remaining: 0, done: true };
            }
            return { ...timer, remaining };
          });
          if (anyDone) beep();
          return next;
        });
      }, 1000);
      return () => window.clearInterval(id);
    }, []);

    // Tastaturnavigasjon: pil/mellomrom/backspace.
    React.useEffect(() => {
      const onKeyDown = (event) => {
        if (finished) return;
        const target = event.target;
        const inControl =
          target instanceof HTMLButtonElement ||
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement;
        switch (event.key) {
          case "ArrowLeft":
          case "ArrowUp":
            event.preventDefault();
            goPrev();
            break;
          case "ArrowRight":
          case "ArrowDown":
            event.preventDefault();
            goNext();
            break;
          case " ":
            if (inControl) return;
            event.preventDefault();
            goNext();
            break;
          case "Backspace":
            event.preventDefault();
            goPrev();
            break;
          default:
            break;
        }
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }, [finished, goNext, goPrev]);

    // Hold skjermen våken mens man lager mat (best-effort).
    React.useEffect(() => {
      let lock = null;
      const nav = navigator;
      if (nav.wakeLock) {
        nav.wakeLock
          .request("screen")
          .then((s) => {
            lock = s;
          })
          .catch(() => undefined);
      }
      return () => {
        if (lock) lock.release().catch(() => undefined);
      };
    }, []);

    // Les opp gjeldende steg når opplesing er på.
    React.useEffect(() => {
      if (!readAloud || finished) {
        cancelSpeech();
        return;
      }
      const active = steps[current];
      if (!active) return;
      speakText(active.text);
      return () => cancelSpeech();
    }, [current, readAloud, finished, steps]);

    // Auto-fremrykk når ALT i mise en place er krysset av (kun én gang).
    React.useEffect(() => {
      if (didAutoAdvance.current) return;
      if (!step || step.kind !== "gather_ingredients") return;
      if (totalGather === 0 || gathered.size < totalGather) return;
      didAutoAdvance.current = true;
      const id = window.setTimeout(() => goNext(), 500);
      return () => window.clearTimeout(id);
    }, [gathered, step, totalGather, goNext]);

    // Avslutnings-hilsen i 4 sekunder, så tilbake til oppskriftene. Nullstill lagret framdrift.
    React.useEffect(() => {
      if (!finished) return;
      try {
        window.localStorage.removeItem(storageKey);
      } catch (e) {}
      const id = window.setTimeout(() => onFinishNavigate && onFinishNavigate(), 4000);
      return () => window.clearTimeout(id);
    }, [finished, storageKey]);

    const toggleGathered = React.useCallback((position) => {
      setGathered((prev) => {
        const n = new Set(prev);
        n.has(position) ? n.delete(position) : n.add(position);
        return n;
      });
    }, []);
    const startTimer = React.useCallback((target) => {
      if (!target.timer) return;
      counter.current += 1;
      const { durationSeconds, label } = target.timer;
      setTimers((prev) => [
        ...prev,
        {
          key: target.id + "-" + counter.current,
          label,
          totalSeconds: durationSeconds,
          endsAt: Date.now() + durationSeconds * 1000,
          remaining: durationSeconds,
          done: false,
        },
      ]);
    }, []);
    const dismissTimer = React.useCallback((key) => {
      setTimers((prev) => prev.filter((t) => t.key !== key));
    }, []);

    // ── Avslutnings-hilsen ──────────────────────────────────────────────────
    const rootCls = "emd-cook" + (mobile ? " emd-cook--mobile" : "");
    if (finished) {
      return (
        <div className={rootCls}>
          <div className="emd-cook__blessing">
            <span className="emd-cook__blessingmark">
              <window.BrandMark size={mobile ? 34 : 40} />
            </span>
            <p className="emd-cook__blessingtext em-display">{BLESSING}</p>
            <p className="em-faint" style={{ fontSize: 13 }}>
              Tar deg tilbake til oppskriftene …
            </p>
          </div>
        </div>
      );
    }

    if (!step)
      return (
        <div className={rootCls}>
          <div className="emd-cook__main">
            <p className="em-muted">Ingen steg å vise.</p>
          </div>
        </div>
      );

    const isLast = current === lastIndex;
    const progress = Math.round(((current + 1) / steps.length) * 100);
    const runningTimer = timers.find((t) => !t.done);
    const kind = KIND[step.kind] || KIND.note;
    const showChecklist = step.kind === "gather_ingredients" && gatherGroups.length > 0;

    return (
      <div className={rootCls}>
        <div className="emd-cook__main">
          {/* Topp: exit, tittel, framdrift, kontroller */}
          <header className="emd-cook__head">
            <div className="emd-cook__bar">
              <button className="emd-cook__exit" onClick={() => onExit && onExit()}>
                <Icon name="close" size={14} /> Avslutt veiledning
              </button>
              <div className="emd-cook__controls">
                {(current > 0 || completed.size > 0 || gathered.size > 0) && (
                  <button className="emd-cook__ctrl" onClick={resetProgress}>
                    <Icon name="swap" size={13} /> Start på nytt
                  </button>
                )}
                <button
                  className={"emd-cook__ctrl" + (readAloud ? " is-on" : "")}
                  aria-pressed={readAloud}
                  onClick={() => setReadAloud((on) => !on)}
                >
                  <Icon name="sound" size={14} /> Les opp · {readAloud ? "på" : "av"}
                </button>
              </div>
            </div>
            <h1 className="emd-cook__title em-display">{recipe.title}</h1>
            <div className="emd-cook__progresshead">
              <span className="em-eyebrow">
                Steg {current + 1} av {steps.length}
              </span>
              <span className="em-faint" style={{ fontSize: 12 }}>
                {progress}%
              </span>
            </div>
            <div className="emd-cook__progress">
              <span style={{ width: progress + "%" }} />
            </div>
            <p className="em-faint emd-cook__tips">
              Tips: piltaster, mellomrom (neste) eller backspace (forrige).
            </p>
          </header>

          {/* Forrige-steg (sammendrag) */}
          {current > 0 && (
            <button className="emd-cook__prev" onClick={goPrev}>
              <span className="em-eyebrow">
                ↑ Forrige{completed.has(current - 1) ? " · ✓ fullført" : ""}
              </span>
              <span className="emd-cook__prevtext">{stepPreview(steps[current - 1])}</span>
            </button>
          )}

          {/* Gjeldende steg */}
          <section className="emd-cook__stepcard">
            <div className="emd-cook__steptop">
              <Chip kind={kind.chip}>{kind.label}</Chip>
              {completed.has(current) && (
                <span className="emd-cook__done">
                  <Icon name="check" size={13} /> Fullført
                </span>
              )}
            </div>

            {showChecklist ? (
              <div className="emd-gather">
                <p className="emd-cook__steptext em-display">Finn frem — kryss av etter hvert.</p>
                {gatherGroups.map((group) => (
                  <div className="emd-gather__group" key={group.categoryLabel}>
                    <div className="em-eyebrow">{group.categoryLabel}</div>
                    <ul className="emd-gather__list">
                      {group.items.map((item) => {
                        const checked = gathered.has(item.position);
                        return (
                          <li key={item.position}>
                            <button
                              className={"emd-gather__item" + (checked ? " is-checked" : "")}
                              aria-pressed={checked}
                              onClick={() => toggleGathered(item.position)}
                            >
                              <span className="emd-gather__box">
                                {checked && <Icon name="check" size={13} />}
                              </span>
                              <span className="emd-gather__label">
                                <span className="em-mono emd-gather__qty">{item.quantity}</span>{" "}
                                {lowerFirst(item.name)}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <p className="emd-cook__steptext em-display">{step.text}</p>
            )}

            {step.equipment.length > 0 && (
              <p className="emd-cook__meta">
                <Icon name="flask" size={14} /> Utstyr: {step.equipment.join(", ")}
              </p>
            )}
            {step.sensoryCue && (
              <p className="emd-cook__cue">
                <Icon name="info" size={14} /> Tegn på at det er klart: {step.sensoryCue}
              </p>
            )}

            {step.timer &&
              (runningTimer ? (
                <button className="emd-cook__timerbtn is-disabled" disabled>
                  <Icon name="clock" size={15} /> Vent til forrige timer er ferdig om{" "}
                  {fmtClock(runningTimer.remaining)}
                </button>
              ) : (
                <button className="emd-cook__timerbtn" onClick={() => startTimer(step)}>
                  <Icon name="clock" size={15} /> Start timer (
                  {fmtClock(step.timer.durationSeconds)})
                </button>
              ))}
          </section>

          {/* Neste / Ferdig */}
          {isLast ? (
            <button className="emd-cook__finish" onClick={() => setFinished(true)}>
              <Icon name="check" size={17} /> Ferdig
            </button>
          ) : (
            <button className="emd-cook__next" onClick={goNext}>
              <span className="emd-cook__nexteyebrow">↓ Neste</span>
              <span className="emd-cook__nexttext">{stepPreview(steps[current + 1])}</span>
            </button>
          )}
        </div>

        {/* Timer-stripe */}
        {timers.length > 0 && (
          <div className="emd-cook__timers">
            <div className="emd-cook__timersinner">
              {timers.map((timer) => (
                <div key={timer.key} className={"emd-timerchip" + (timer.done ? " is-done" : "")}>
                  <Icon name="clock" size={14} />
                  <span className="emd-timerchip__label">{timer.label}</span>
                  <span className="em-mono emd-timerchip__clock">
                    {timer.done ? "Ferdig!" : fmtClock(timer.remaining)}
                  </span>
                  <button
                    className="emd-timerchip__x"
                    aria-label="Lukk timer"
                    onClick={() => dismissTimer(timer.key)}
                  >
                    <Icon name="close" size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  Object.assign(window, { CookMode, DCookMode: CookMode });
})();
