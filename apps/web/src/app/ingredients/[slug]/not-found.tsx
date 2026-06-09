import Link from "next/link";

// Vises (med HTTP 404) når en ingrediens-slug ikke finnes – kalt via notFound() i page.tsx.
export default function IngredientNotFound() {
  return (
    <div className="space-y-4">
      <Link href="/ingredients" className="text-sm text-gray-500 hover:text-gray-800">
        ← Tilbake til ingredienser
      </Link>
      <div className="rounded-xl border border-gray-200 bg-gray-50 p-5 text-gray-700">
        <p className="text-sm">Fant ingen ingrediens med denne adressen.</p>
      </div>
    </div>
  );
}
