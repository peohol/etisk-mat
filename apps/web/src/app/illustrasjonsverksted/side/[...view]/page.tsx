import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Example } from "../../examples";
import { SITUATION_IDS, SITUATIONS } from "../../situations";

export const metadata: Metadata = {
  title: "Eksempel – Etisk mat",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** Sidene illustrasjonsverkstedet viser i rammene sine. De finnes aldri i produksjon. */
export default async function ExamplePage({ params }: { params: Promise<{ view: string[] }> }) {
  const path = (await params).view.join("/");
  const id = SITUATION_IDS.find((situation) => SITUATIONS[situation].path === path);
  if (process.env.VERCEL_ENV === "production" || !id) notFound();
  return <Example id={id} />;
}
