import Link from "next/link";
import type { ReactNode } from "react";
import type { IconName } from "@etisk-mat/ui";
import { EntityThumbnail } from "@/components/EntityThumbnail";

/** En rad med bilde, navn og en liten tilleggsopplysning. Står i `.emd-cards--rows`. */
export function LinkRow({
  href,
  icon,
  imageUrl,
  thumbnailSize,
  title,
  detail,
}: {
  href: string;
  icon: IconName;
  imageUrl?: string;
  thumbnailSize: number;
  title: ReactNode;
  detail?: ReactNode;
}) {
  return (
    <Link href={href} className="em-linkrow">
      <EntityThumbnail imageUrl={imageUrl} icon={icon} size={thumbnailSize} />
      <span className="em-linkrow__text">
        <span className="em-linkrow__title">{title}</span>
        {detail ? <span className="em-linkrow__detail">{detail}</span> : null}
      </span>
    </Link>
  );
}
