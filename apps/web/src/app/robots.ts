import type { MetadataRoute } from "next";

// Vercel setter `VERCEL_PROJECT_PRODUCTION_URL` til prod-domenet automatisk (speiler layout.tsx).
const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
const siteUrl = vercelHost ? `https://${vercelHost}` : "http://localhost:3000";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Admin-flaten er uansett auth-gatet, men skal ikke indekseres.
        disallow: "/admin",
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
