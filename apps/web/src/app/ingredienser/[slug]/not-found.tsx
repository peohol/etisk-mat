import Link from "next/link";

// Vises (med HTTP 404) når en ingrediens-slug ikke finnes – kalt via notFound() i page.tsx.
export default function IngredientNotFound() {
  return (
    <div className="space-y-4">
      <Link href="/ingredienser" className="em-linkbtn">
        ← Tilbake til ingredienser
      </Link>
      <div className="em-caveat">
        <div>Fant ingen ingrediens med denne adressen.</div>
      </div>
    </div>
  );
}
