import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ButtonLab } from "../../ButtonLab";
import { DrawingLab } from "../../DrawingLab";

export const metadata: Metadata = {
  title: "Prøveside – Etisk mat",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const PAGES = { knapper: ButtonLab, tegninger: DrawingLab } as const;

/** Prøvesidene materialverkstedet viser i rammene sine. De finnes aldri i produksjon. */
export default async function LabPage({ params }: { params: Promise<{ view: string[] }> }) {
  const id = (await params).view.join("/");
  if (process.env.VERCEL_ENV === "production" || !(id in PAGES)) notFound();
  const Page = PAGES[id as keyof typeof PAGES];
  return <Page />;
}
