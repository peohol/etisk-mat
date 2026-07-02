"use client";

import { useMemo, useState } from "react";
import { Icon } from "@etisk-mat/ui";
import { AnimatedDetails } from "@/components/AnimatedDetails";

/*
 * Søkbar, gruppert kildeoversikt for admin (ADR 0152). All tekst er dagligdags norsk – ingen
 * tekniske statuskoder. Visningsmodellene bygges server-side (page.tsx); denne komponenten står
 * kun for søk/filtrering og presentasjon.
 */

export interface SourceCardView {
  id: string;
  title: string;
  publisher?: string;
  url?: string;
  /** «I bruk» / «Begrenset bruk» / «Under vurdering» / «Ikke godkjent». */
  statusKey: "in_use" | "limited" | "in_review" | "rejected";
  /** Hva kilden brukes til (dagligdagse etiketter, f.eks. «Næringsinnhold»). */
  usedFor: string[];
  /** Kort, folkelig oppsummering av hva kilden er. */
  summary: string;
  /** «Sist vurdert 12. juni 2026 · neste gjennomgang juni 2027». */
  reviewedLine?: string;
  /** Ting å være obs på (allerede norsk klartekst). */
  caveats: string[];
  /** Ekstra detaljer for spesielt interesserte (lisens, kvalitet, hva som mangler). */
  details: { label: string; text: string }[];
  searchText: string;
}

const STATUS_META: Record<
  SourceCardView["statusKey"],
  { label: string; chip: string; explanation: string }
> = {
  in_use: {
    label: "I bruk",
    chip: "bg-green-100 text-green-900",
    explanation: "Kilden er godkjent, og tall fra den vises i appen.",
  },
  limited: {
    label: "Begrenset bruk",
    chip: "bg-orange-100 text-orange-900",
    explanation:
      "Kilden brukes bare som faglig referanse eller til kontroll – ikke som datakilde i appen.",
  },
  in_review: {
    label: "Under vurdering",
    chip: "bg-amber-100 text-amber-900",
    explanation: "Kilden er ikke tatt i bruk ennå. Den vurderes før den eventuelt godkjennes.",
  },
  rejected: {
    label: "Ikke godkjent",
    chip: "bg-red-100 text-red-900",
    explanation: "Kilden er vurdert og valgt bort.",
  },
};

const GROUP_ORDER: SourceCardView["statusKey"][] = ["in_use", "limited", "in_review", "rejected"];

function SourceCard({ source }: { source: SourceCardView }) {
  const status = STATUS_META[source.statusKey];
  return (
    <li className="em-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-1 text-base font-semibold text-gray-900">{source.title}</h3>
        <span
          className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${status.chip}`}
        >
          {status.label}
        </span>
      </div>
      {source.publisher ? (
        <p className="mt-0.5 text-sm text-gray-500">Utgitt av {source.publisher}</p>
      ) : null}

      {source.usedFor.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {source.usedFor.map((label) => (
            <span key={label} className="em-chip em-chip--neutral" style={{ fontSize: 12 }}>
              {label}
            </span>
          ))}
        </div>
      ) : null}

      <p className="mt-2 text-sm text-gray-700">{source.summary}</p>

      {source.caveats.length > 0 ? (
        <ul className="mt-2 list-inside list-disc text-sm text-gray-600">
          {source.caveats.map((caveat, index) => (
            <li key={`${source.id}-caveat-${index}`}>{caveat}</li>
          ))}
        </ul>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        {source.url ? (
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-gray-900 underline"
          >
            Besøk kilden <Icon name="external" size={12} />
          </a>
        ) : null}
        {source.reviewedLine ? (
          <span className="text-gray-500">{source.reviewedLine}</span>
        ) : null}
      </div>

      {source.details.length > 0 ? (
        <AnimatedDetails
          className="mt-3 text-sm"
          summaryClassName="cursor-pointer text-gray-600 hover:text-gray-900"
          summary="Mer om denne kilden"
        >
          <div className="space-y-2 text-gray-700">
            {source.details.map((detail) => (
              <p key={detail.label}>
                <span className="font-medium">{detail.label}: </span>
                {detail.text}
              </p>
            ))}
          </div>
        </AnimatedDetails>
      ) : null}
    </li>
  );
}

export function SourcesBrowser({ sources }: { sources: SourceCardView[] }) {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();

  const groups = useMemo(() => {
    const hits = query
      ? sources.filter((source) => source.searchText.includes(query))
      : sources;
    return GROUP_ORDER.map((statusKey) => ({
      statusKey,
      meta: STATUS_META[statusKey],
      sources: hits.filter((source) => source.statusKey === statusKey),
    })).filter((group) => group.sources.length > 0);
  }, [sources, query]);

  return (
    <div className="space-y-8">
      <div className="em-search" style={{ maxWidth: 420 }}>
        <Icon name="search" size={17} />
        <input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Søk etter kilde eller bruksområde …"
          aria-label="Søk i kildene"
        />
        {q ? (
          <button
            type="button"
            className="em-sheet__close"
            style={{ width: 24, height: 24 }}
            onClick={() => setQ("")}
            aria-label="Tøm søk"
          >
            <Icon name="close" size={13} />
          </button>
        ) : null}
      </div>

      {groups.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
          Ingen kilder passer søket.
        </p>
      ) : (
        groups.map((group) => (
          <section key={group.statusKey}>
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="text-lg font-semibold text-gray-900">{group.meta.label}</h2>
              <span className="text-sm text-gray-500">({group.sources.length})</span>
            </div>
            <p className="mt-0.5 text-sm text-gray-600">{group.meta.explanation}</p>
            <ul className="mt-3 space-y-3">
              {group.sources.map((source) => (
                <SourceCard key={source.id} source={source} />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
