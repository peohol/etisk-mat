import type { Metadata } from "next";
import { Icon } from "@etisk-mat/ui";
import { PantryMatcher } from "@/components/PantryMatcher";
import { loadPreferences } from "@/app/konto/preferences-actions";
import { loadPlannedRecipeIds } from "@/lib/shopping-list/shopping-list";
import { toServerPreferences } from "@/lib/preferences/types";
import { loadPantry } from "./pantry";

export const metadata: Metadata = {
  title: "Hva kan jeg lage? – Etisk mat",
  description:
    "Velg ingrediensene du har, så foreslår vi oppskrifter rangert etter hvor godt de passer.",
};

// Leser ev. innlogget brukers lagrede preferanser – kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function HvaKanJegLagePage() {
  const pantry = await loadPantry();
  // Innlogget brukers serverlagrede preferanser (null hvis ikke innlogget → klienten bruker localStorage).
  const userPrefs = await loadPreferences();
  const isLoggedIn = userPrefs !== null;
  const serverInitial = toServerPreferences(userPrefs);
  // Rettene som allerede ligger i handlelista (kun innlogget) – for «I handlelista»-tilstand på kortene.
  const plannedRecipeIds = isLoggedIn ? [...(await loadPlannedRecipeIds())] : [];

  return (
    <div className="emd-page lx-page lx-page--pantry">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name="fridge" size={26} />
            Hva kan jeg lage?
          </h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 620 }}>
            Huk av ingrediensene du har hjemme, så rangerer vi oppskriftene etter hvor godt de
            passer. Du kan også la oss erstatte kjøtt og fisk med vegetariske alternativer du har
            tilgjengelig. Utvalget huskes automatisk
            {isLoggedIn ? " på kontoen din (følger deg på alle enheter)" : " i denne nettleseren"}.
            {isLoggedIn
              ? " Trykk «Legg til i handleliste» på en rett for å samle det du mangler på" +
                " Handleliste-siden."
              : " Logg inn for å legge retter i handlelista di."}
          </p>
        </div>
      </div>
      <PantryMatcher
        {...pantry}
        isLoggedIn={isLoggedIn}
        serverInitial={serverInitial}
        plannedRecipeIds={plannedRecipeIds}
      />
    </div>
  );
}
