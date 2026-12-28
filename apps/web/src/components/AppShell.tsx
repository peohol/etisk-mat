"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent, ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Icon, Wordmark } from "@etisk-mat/ui";
import {
  EMPTY_SEARCH_PREVIEW,
  filterSearchPreview,
  type SearchPreviewData,
} from "@/lib/search-preview";
import { AUTH_CHANGED_EVENT } from "@/lib/auth-events";
import { BreathingLogo } from "./BreathingLogo";
import { SuggestionGroup, SuggestionRow } from "./SearchSuggestion";
import { startNavigationLoading } from "./NavigationLoader";
import {
  ADMIN_LABEL,
  badgeCountForHref,
  buildNav,
  EMPTY_ADMIN_TASK_COUNTS,
  leafActive,
  type AdminTaskCountsView,
  type NavGroup,
} from "./app-nav";
import { fetchAdminTaskCounts, onAdminTaskCounts } from "@/lib/admin-task-counts";

/* Selve navigasjonsdataene (toppnav/bunnfaner) bor i ./app-nav, så de kan enhetstestes uten React
   og utvides ett sted. AppShell står for oppførselen rundt dem (nedtrekk, oppsprett, søk). */

/** Én gruppe i forhåndsvisningen (Favoritter / Oppskrifter / Ingredienser). */
// SuggestionGroup/SuggestionRow er flyttet til ./SearchSuggestion (delt med ingrediens-pickeren).

/**
 * Søkefeltet med live forhåndsvisning av treff. Mens man skriver vises favoritter (øverst),
 * oppskrifter og ingredienser (opptil 3 av hver) i en nedtrekksmeny man kan navigere direkte fra.
 * ENTER i feltet tar deg til den fulle resultatsiden (/sok), som før – det samme gjør «Vis alle
 * resultater» nederst. Indeksen hentes på nytt hver gang feltet tas i bruk (så favorittene følger
 * innlogget bruker) og filtreres lokalt mens man skriver.
 */
function SearchBox({ heightDesktop }: { heightDesktop?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<SearchPreviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const query = q.trim();
  const hits = useMemo(
    () => filterSearchPreview(data ?? EMPTY_SEARCH_PREVIEW, query),
    [data, query],
  );
  const hasHits = hits.favorites.length + hits.recipes.length + hits.ingredients.length > 0;
  // Forhåndsvisningen vises kun når feltet er i bruk (fokusert + man har skrevet noe).
  const showMenu = open && query.length > 0;

  const goToResults = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text) return;
      setOpen(false);
      // Samlet søkeside med både oppskrifter og ingredienser. Hopp over hvis vi allerede står på
      // nøyaktig samme søk – da skjer ingen ny lasting, og indikatoren ville blitt hengende.
      const target = `/sok?q=${encodeURIComponent(text)}`;
      if (target === window.location.pathname + window.location.search) return;
      startNavigationLoading(); // søket navigerer programmatisk, ikke via en <a>
      router.push(target);
    },
    [router],
  );

  // Hent forhåndsvisningsindeksen på nytt hver gang feltet tas i bruk. Favorittene er
  // brukerspesifikke, og AppShell lever i rot-layouten på tvers av klientnavigasjon – cachet vi
  // svaret for fanas levetid, ville et kontoskifte i samme fane (inn-/utlogging redirecter
  // klient-side) fortsatt vist forrige brukers favoritter, eller et tomt anonymt sett etter
  // innlogging. Et nytt kall leser cookiene på nytt. De offentlige oppskriftene/ingrediensene
  // beholdes mens kallet pågår (ingen flimring), mens favorittene tømmes straks så feil konto sine
  // aldri vises. Feiler stille – ENTER tar deg fortsatt til /sok.
  const inflightRef = useRef(false);
  const loadIndex = useCallback(() => {
    if (inflightRef.current) return;
    inflightRef.current = true;
    setLoading(true);
    setData((prev) => (prev ? { ...prev, favorites: [] } : prev));
    fetch("/api/sok/forhandsvisning")
      .then((res) => (res.ok ? (res.json() as Promise<SearchPreviewData>) : null))
      .then((json) => {
        if (json) setData(json);
      })
      .catch(() => {
        /* forhåndsvisning er valgfri */
      })
      .finally(() => {
        inflightRef.current = false;
        setLoading(false);
      });
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    goToResults(q);
  };

  // Pil ned flytter fokus inn i forslagslista; Escape lukker. ENTER håndteres av form-submit (→ /sok).
  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setOpen(false);
    } else if (event.key === "ArrowDown" && showMenu) {
      const first = menuRef.current?.querySelector<HTMLElement>("[data-suggestion]");
      if (first) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  // Rovende fokus i forslagslista (pil opp/ned), Escape tilbake til feltet. Lenkene/knappen aktiveres
  // med ENTER/klikk på vanlig vis når de har fokus.
  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      inputRef.current?.focus();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>("[data-suggestion]") ?? [],
    );
    if (items.length === 0) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") {
      (items[current + 1] ?? items[0])?.focus();
    } else if (current <= 0) {
      inputRef.current?.focus();
    } else {
      items[current - 1]?.focus();
    }
  };

  return (
    <div
      className="em-searchbox"
      onBlur={(event) => {
        // Lukk når fokus forlater hele søkeboksen (felt + forslag), men ikke når det flytter seg
        // mellom dem (samme mønster som desktop-nedtrekkene).
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <form
        onSubmit={submit}
        className="em-search"
        style={heightDesktop ? { height: 40 } : undefined}
      >
        <Icon name="search" size={17} />
        <input
          ref={inputRef}
          value={q}
          onChange={(event) => {
            setQ(event.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            setOpen(true);
            loadIndex();
          }}
          onKeyDown={onInputKeyDown}
          placeholder="Søk oppskrift eller ingrediens …"
          aria-label="Søk"
          role="combobox"
          aria-expanded={showMenu}
          aria-controls={showMenu ? "em-search-suggestions" : undefined}
          aria-autocomplete="list"
          autoComplete="off"
        />
        {q ? (
          <button
            type="button"
            className="em-sheet__close"
            style={{ width: 24, height: 24 }}
            onClick={() => {
              setQ("");
              inputRef.current?.focus();
            }}
            aria-label="Tøm søk"
          >
            <Icon name="close" size={13} />
          </button>
        ) : null}
      </form>

      {showMenu ? (
        <div ref={menuRef} className="em-searchmenu" onKeyDown={onMenuKeyDown}>
          <div id="em-search-suggestions" role="listbox" aria-label="Søkeforslag">
            {hits.favorites.length > 0 ? (
              <SuggestionGroup label="Favoritter" icon="favorite">
                {hits.favorites.map((favorite) => (
                  <SuggestionRow
                    key={`fav-${favorite.href}`}
                    href={favorite.href}
                    icon={favorite.kind === "recipe" ? "book" : "ingredient"}
                    title={favorite.title}
                    imageUrl={favorite.imageUrl}
                    onSelect={() => setOpen(false)}
                  />
                ))}
              </SuggestionGroup>
            ) : null}

            {hits.recipes.length > 0 ? (
              <SuggestionGroup label="Oppskrifter" icon="book">
                {hits.recipes.map((recipe) => (
                  <SuggestionRow
                    key={`rec-${recipe.slug}`}
                    href={`/oppskrifter/${recipe.slug}`}
                    icon="book"
                    title={recipe.title}
                    sub={recipe.description}
                    imageUrl={recipe.imageUrl}
                    onSelect={() => setOpen(false)}
                  />
                ))}
              </SuggestionGroup>
            ) : null}

            {hits.ingredients.length > 0 ? (
              <SuggestionGroup label="Ingredienser" icon="ingredient">
                {hits.ingredients.map((ingredient) => (
                  <SuggestionRow
                    key={`ing-${ingredient.slug}`}
                    href={`/ingredienser/${ingredient.slug}`}
                    icon="ingredient"
                    title={ingredient.name}
                    sub={ingredient.sub}
                    imageUrl={ingredient.imageUrl}
                    onSelect={() => setOpen(false)}
                  />
                ))}
              </SuggestionGroup>
            ) : null}

            {!hasHits ? (
              <p className="em-searchmenu__empty" role="status">
                {loading ? "Søker …" : `Ingen forslag for «${query}»`}
              </p>
            ) : null}
          </div>

          <button
            type="button"
            data-suggestion
            className="em-searchmenu__all"
            onClick={() => goToResults(q)}
          >
            <Icon name="search" size={15} />
            <span>Vis alle resultater</span>
            <Icon name="chevron" size={15} />
          </button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Én desktop-nedtrekksknapp. Avdekkes ved hover (mus), Enter (tastatur) og trykk (touch);
 * lukkes når man velger en underside, forlater gruppa med musa, trykker Esc, eller flytter fokus
 * ut. Synligheten styres KUN av `open` (klassen `is-open`) – ingen CSS-hover som kan henge etter et
 * klikk. Alle gruppene rendres gjennom denne komponenten, så de oppfører seg likt (og nye grupper
 * arver oppførselen automatisk).
 */
function DesktopNavGroup({
  item,
  pathname,
  open,
  onOpen,
  onClose,
  triggerBadge = 0,
  badgeForHref,
}: {
  item: NavGroup;
  pathname: string;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  /** Samlet tallindikator på selve gruppeknappen (0 = ingen). Brukes av «Admin»-gruppa. */
  triggerBadge?: number;
  /** Tallindikator per underside (0 = ingen). Brukes av «Admin»-gruppa. */
  badgeForHref?: (href: string) => number;
}) {
  return (
    <div
      className="emd-navgroup"
      onMouseEnter={onOpen}
      onMouseLeave={onClose}
      onBlur={(event) => {
        // Lukk når fokus forlater hele gruppa (tastatur: tab ut av menyen).
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <button
        type="button"
        className="emd-navtrigger"
        data-active={item.match(pathname)}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => (open ? onClose() : onOpen())}
        style={{ position: "relative" }}
      >
        <Icon name={item.icon} size={15} />
        <span className="emd-nav__label">{item.label}</span>
        <Icon name="chevronDown" size={13} />
        {triggerBadge > 0 ? (
          <span
            className="em-navbadge"
            aria-label={`${triggerBadge} oppgave${triggerBadge === 1 ? "" : "r"} venter`}
          >
            {triggerBadge > 99 ? "99+" : triggerBadge}
          </span>
        ) : null}
      </button>
      <div className={`emd-navmenu${open ? " is-open" : ""}`} role="menu">
        {item.items.map((leaf) => {
          const badge = badgeForHref?.(leaf.href) ?? 0;
          return (
            <Link
              key={leaf.href}
              href={leaf.href}
              role="menuitem"
              data-active={leafActive(pathname, leaf.href)}
              onClick={onClose}
            >
              <Icon name={leaf.icon} size={16} />
              <span>{leaf.label}</span>
              {badge > 0 ? (
                <span className="em-navbadge em-navbadge--inline" aria-hidden="true">
                  {badge > 99 ? "99+" : badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  // ÉN åpen gruppe (etikett) for hele navet. Både desktop-nedtrekket og mobil-oppsprett styres av
  // denne ene tilstanden, så alle dropdown-knapper oppfører seg likt: de avdekkes ved hover/trykk og
  // lukkes deterministisk når man velger en underside (ingen CSS-hover som «henger» etterpå).
  const [openGroup, setOpenGroup] = useState<string | null>(null);

  // For admins vises en egen «Admin»-gruppe (tannhjul); for alle andre finnes den ikke.
  const [isAdmin, setIsAdmin] = useState(false);
  const nav = useMemo(() => buildNav(isAdmin), [isAdmin]);
  // Ventende admin-oppgaver (ADR 0152): rød tallindikator på Admin-knappen (totalen) og på
  // undersidene i nedtrekket. Hentes kun for admins.
  const [adminCounts, setAdminCounts] = useState<AdminTaskCountsView>(EMPTY_ADMIN_TASK_COUNTS);

  // Admin-status hentes KLIENT-side (ikke i rot-layouten), så de offentlige sidene forblir statiske –
  // auth-sjekken holdes utenfor sidegjengivelsen (Codex P2, PR #267). Oppdaterer KUN ved svar (aldri
  // nullstiller underveis), så lenka ikke blafrer. Feiler stille – /admin er uansett gjerdet inn
  // server-side.
  const refreshAdmin = useCallback((signal?: AbortSignal) => {
    fetch("/api/meg/admin", signal ? { signal } : undefined)
      .then((res) => (res.ok ? (res.json() as Promise<{ isAdmin: boolean }>) : null))
      .then((json) => {
        if (json) setIsAdmin(json.isAdmin);
        if (json?.isAdmin) {
          // Oppgavetallene hentes separat (tyngre kall, delt kortlevd cache med admin-menyen) og
          // feiler stille – de er pynt.
          fetchAdminTaskCounts().then((counts) => {
            if (counts) setAdminCounts(counts);
          });
        }
      })
      .catch(() => {
        /* avbrutt eller feilet – admin-lenke er valgfri */
      });
  }, []);

  useEffect(() => onAdminTaskCounts(setAdminCounts), []);

  // Hent ved oppstart og ved hver navigasjon (avbryt forrige kall). En innlogget admin har som regel
  // en vedvarende økt, så lenka er på plass allerede ved første lasting.
  useEffect(() => {
    const controller = new AbortController();
    refreshAdmin(controller.signal);
    return () => controller.abort();
  }, [pathname, refreshAdmin]);

  // Oppdater UMIDDELBART ved inn-/utlogging: /konto sender AUTH_CHANGED_EVENT når økten endres (login
  // redirecter til /konto uten at stien endres, så pathname-effekten over fanger det ikke), og da
  // henter vi admin-status på nytt så «Admin» dukker opp/forsvinner uten full nylasting.
  useEffect(() => {
    const handler = () => refreshAdmin();
    window.addEventListener(AUTH_CHANGED_EVENT, handler);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, handler);
  }, [refreshAdmin]);

  // Lukk åpen gruppe ved navigasjon (gjelder begge layout).
  useEffect(() => {
    setOpenGroup(null);
  }, [pathname]);

  // Veiledet matlaging er en fokus-modus uten nettsted-chrome.
  if (pathname.endsWith("/cook")) {
    return <>{children}</>;
  }

  const openItems = nav.find(
    (item): item is NavGroup => item.kind === "group" && item.label === openGroup,
  );

  return (
    <div className="em-shell">
      {/* Desktop: topp-nav */}
      <header className="emd-topbar">
        <div className="emd-topbar__inner">
          <Link href="/" className="emd-brand">
            <span className="emd-brand__mark">
              <BreathingLogo size={34} tone="clay" calm respectReducedMotion />
            </span>
            <Wordmark className="em-wordmark" />
          </Link>
          <nav className="emd-nav">
            {nav.map((item) =>
              item.kind === "link" ? (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={item.match(pathname)}
                  aria-label={item.label}
                >
                  <Icon name={item.icon} size={15} />
                  <span className="emd-nav__label">{item.label}</span>
                </Link>
              ) : (
                <DesktopNavGroup
                  key={item.label}
                  item={item}
                  pathname={pathname}
                  open={openGroup === item.label}
                  onOpen={() => setOpenGroup(item.label)}
                  onClose={() => setOpenGroup(null)}
                  triggerBadge={item.label === ADMIN_LABEL ? adminCounts.total : 0}
                  badgeForHref={
                    item.label === ADMIN_LABEL
                      ? (href) => badgeCountForHref(href, adminCounts)
                      : undefined
                  }
                />
              ),
            )}
          </nav>
          <div className="emd-topbar__search">
            <SearchBox heightDesktop />
          </div>
        </div>
      </header>

      {/* Mobil: topbar */}
      <div className="em-mtopbar">
        <Link href="/" className="em-mtopbar__mark" aria-label="Etisk mat – forside">
          <BreathingLogo size={30} tone="clay" calm respectReducedMotion />
        </Link>
        <Link href="/" className="em-mtopbar__title">
          <Wordmark className="em-wordmark" />
        </Link>
        <Link href="/sok" className="lx-only lx-mtop__search" aria-label="Søk">
          <Icon name="search" size={22} />
        </Link>
      </div>

      <main className="em-main">{children}</main>

      {/* Mobil: bunnfaner (grupper åpner en oppsprett-meny). Bakteppet ligger UTENFOR fanelinja, så
          fanene selv forblir trykkbare mens menyen er åpen. */}
      {openItems ? (
        <div className="em-tabbackdrop" aria-hidden="true" onClick={() => setOpenGroup(null)} />
      ) : null}
      <nav className="em-tabbar">
        {openItems ? (
          <div className="em-tabmenu" role="menu">
            {openItems.items.map((leaf) => {
              const badge =
                openItems.label === ADMIN_LABEL ? badgeCountForHref(leaf.href, adminCounts) : 0;
              return (
                <Link
                  key={leaf.href}
                  href={leaf.href}
                  role="menuitem"
                  data-active={leafActive(pathname, leaf.href)}
                  onClick={() => setOpenGroup(null)}
                >
                  <Icon name={leaf.icon} size={18} />
                  <span>{leaf.label}</span>
                  {badge > 0 ? (
                    <span className="em-navbadge em-navbadge--inline" aria-hidden="true">
                      {badge > 99 ? "99+" : badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        ) : null}
        {nav.map((item) =>
          item.kind === "link" ? (
            <Link
              key={item.href}
              href={item.href}
              className="em-tab"
              aria-current={item.match(pathname)}
            >
              <Icon name={item.icon} size={21} />
              <span>{item.label}</span>
            </Link>
          ) : (
            <button
              key={item.label}
              type="button"
              className="em-tab"
              aria-current={item.match(pathname)}
              aria-haspopup="true"
              aria-expanded={openGroup === item.label}
              onClick={() => setOpenGroup(openGroup === item.label ? null : item.label)}
              style={{ position: "relative" }}
            >
              <Icon name={item.icon} size={21} />
              <span>{item.mobileLabel ?? item.label}</span>
              {item.label === ADMIN_LABEL && adminCounts.total > 0 ? (
                <span
                  className="em-navbadge em-navbadge--tab"
                  aria-label={`${adminCounts.total} oppgaver venter`}
                >
                  {adminCounts.total > 99 ? "99+" : adminCounts.total}
                </span>
              ) : null}
            </button>
          ),
        )}
      </nav>
    </div>
  );
}
