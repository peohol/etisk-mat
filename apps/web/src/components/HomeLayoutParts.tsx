import Image from "next/image";
import Link from "next/link";
import { Icon, type IconName } from "@etisk-mat/ui";
import type { RecipeListItem } from "@/lib/recipe-list";

/* Deler av forsiden som bare noen av layoutene i layoutverkstedet viser. */

const SHORTCUTS: readonly { href: string; icon: IconName; label: string }[] = [
  { href: "/oppskrifter", icon: "book", label: "Alle oppskrifter" },
  { href: "/hva-kan-jeg-lage", icon: "fridge", label: "Hva kan jeg lage?" },
  { href: "/ingredienser", icon: "ingredient", label: "Ingredienser" },
];

export function HomeSearch() {
  return (
    <div className="lx-only lx-homesearch">
      <form action="/sok" className="em-search" role="search">
        <Icon name="search" size={18} />
        <input name="q" placeholder="Søk oppskrift eller ingrediens …" aria-label="Søk" />
      </form>
      <nav className="lx-shortcuts" aria-label="Snarveier">
        {SHORTCUTS.map(({ href, icon, label }) => (
          <Link key={href} href={href}>
            <Icon name={icon} size={22} />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function HomeCover({ recipe }: { recipe: RecipeListItem }) {
  if (!recipe.imageUrl) return null;
  return (
    <Link href={`/oppskrifter/${recipe.slug}`} className="lx-only lx-cover">
      <span className="lx-cover__image">
        <Image
          src={recipe.imageUrl}
          alt=""
          fill
          sizes="(max-width: 860px) 100vw, 700px"
          style={{ objectFit: "cover" }}
        />
      </span>
      <span className="lx-cover__caption">
        <strong>{recipe.title}</strong>
        {recipe.totalTimeMinutes != null ? <span>{recipe.totalTimeMinutes} min</span> : null}
      </span>
    </Link>
  );
}
