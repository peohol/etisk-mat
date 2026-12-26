import { ALLERGEN_LABELS_NB, allergenNotesNb, type RecipeAllergens } from "@etisk-mat/domain";
import { Chip } from "@etisk-mat/ui";

/* Allergenene i en rett: sikre allergener som røde merker, og forbeholdene (varierer mellom merker,
   ukjent innhold) som tekst, så de aldri kan forveksles. Delt av oppskriftskortet og oppskriftssiden. */

export function AllergenInfo({ allergens }: { allergens: RecipeAllergens }) {
  const notes = allergenNotesNb(allergens);
  return (
    <>
      {allergens.certain.length > 0 ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {allergens.certain.map((allergen) => (
            <Chip key={allergen} kind="danger" icon="ban">
              {ALLERGEN_LABELS_NB[allergen]}
            </Chip>
          ))}
        </div>
      ) : null}
      {notes.map((note) => (
        <p key={note.text} style={{ fontSize: 13, lineHeight: 1.5 }}>
          <strong>{note.label}:</strong> {note.text}
        </p>
      ))}
    </>
  );
}
