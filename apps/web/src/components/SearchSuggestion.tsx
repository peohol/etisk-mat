"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@etisk-mat/ui";
import type { IconName } from "@etisk-mat/ui";
import { EntityThumbnail } from "@/components/EntityThumbnail";

/* Delte forhåndsvisnings-byggeklosser (samme utseende, `em-searchmenu__*`-stilene). Brukes av
   topbar-søket (lenke-rader som navigerer) og av ingrediens-pickeren i allergen-seksjonen
   (knapp-rader som legger ingrediensen i «unngå»-lista). */

export function SuggestionGroup({
  label,
  icon,
  children,
}: {
  label: string;
  icon: IconName;
  children: ReactNode;
}) {
  return (
    <div className="em-searchmenu__group" role="group" aria-label={label}>
      <div className="em-searchmenu__label" aria-hidden="true">
        <Icon name={icon} size={12} />
        <span>{label}</span>
      </div>
      {children}
    </div>
  );
}

/**
 * Én forslagsrad. Med `href` blir den en lenke (navigerer); ellers en knapp som kaller `onSelect`
 * (f.eks. «legg til»). `data-suggestion` gjør den til et pil-mål i topbar-søket. `trailingIcon` vises
 * helt til høyre (f.eks. «+»).
 */
export function SuggestionRow({
  icon,
  title,
  sub,
  href,
  onSelect,
  trailingIcon,
  imageUrl,
}: {
  icon: IconName;
  title: string;
  sub?: string;
  href?: string;
  onSelect?: () => void;
  trailingIcon?: IconName;
  /** Miniatyrbilde (ADR 0150) – vises i stedet for ikonet når raden gjelder en oppskrift/ingrediens. */
  imageUrl?: string;
}) {
  const inner = (
    <>
      <EntityThumbnail
        imageUrl={imageUrl}
        icon={icon}
        size={30}
        radius={9}
        className="em-searchmenu__itemicon"
      />
      <span className="em-searchmenu__itemtext">
        <span className="em-searchmenu__itemtitle">{title}</span>
        {sub ? <span className="em-searchmenu__itemsub">{sub}</span> : null}
      </span>
      {trailingIcon ? (
        <span style={{ marginLeft: "auto", display: "flex" }}>
          <Icon name={trailingIcon} size={15} />
        </span>
      ) : null}
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="em-searchmenu__item"
        role="option"
        data-suggestion
        onClick={onSelect}
      >
        {inner}
      </Link>
    );
  }
  return (
    <button
      type="button"
      className="em-searchmenu__item"
      role="option"
      data-suggestion
      // Hindre at søkefeltet mister fokus før klikket registreres (forhåndsvisningen lukkes på blur).
      onMouseDown={(event) => event.preventDefault()}
      onClick={onSelect}
      style={{
        background: "none",
        border: "none",
        width: "100%",
        textAlign: "left",
        cursor: "pointer",
        font: "inherit",
      }}
    >
      {inner}
    </button>
  );
}
