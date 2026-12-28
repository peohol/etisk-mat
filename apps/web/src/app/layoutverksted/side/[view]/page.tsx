import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Example, isExampleView } from "../../examples";

export const metadata: Metadata = {
  title: "Eksempel – Etisk mat",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** Eksemplene i layoutverkstedet. De finnes aldri i produksjon. */
export default async function ExamplePage({ params }: { params: Promise<{ view: string }> }) {
  const { view } = await params;
  if (process.env.VERCEL_ENV === "production" || !isExampleView(view)) notFound();
  return <Example view={view} />;
}
