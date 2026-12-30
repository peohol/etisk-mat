import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Workshop } from "./Workshop";

export const metadata: Metadata = {
  title: "Illustrasjonsverksted – Etisk mat",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** Verkstedet er bare til forhåndsvisningen, og skal aldri være med i produksjon. */
export default function WorkshopPage() {
  if (process.env.VERCEL_ENV === "production") notFound();
  return <Workshop />;
}
