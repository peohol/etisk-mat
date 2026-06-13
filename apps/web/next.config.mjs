/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Interne pakker eksporteres som TypeScript-kilde og kompileres av Next.
  transpilePackages: [
    "@etisk-mat/domain",
    "@etisk-mat/example-data",
    "@etisk-mat/impact",
    "@etisk-mat/matvaretabellen",
    "@etisk-mat/repository",
    "@etisk-mat/scoring",
    "@etisk-mat/sources",
    "@etisk-mat/ui",
    "@etisk-mat/validation",
  ],
};

export default nextConfig;
