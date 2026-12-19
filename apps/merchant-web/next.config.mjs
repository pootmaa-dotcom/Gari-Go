/** @type {import('next').NextConfig} */
// The seller console is a set of client-side screens over the API, so it can be
// shipped as static files. That is how it is hosted: a static site on Railway's
// edge, which is free, does not sleep and consumes no compute credit. Set
// NEXT_OUTPUT=export to produce that build; without it the app builds and runs
// as a normal Next server for local work.
const staticExport = process.env.NEXT_OUTPUT === "export";

const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@gari-go/ui-web", "@gari-go/shared"],
  ...(staticExport
    ? { output: "export", images: { unoptimized: true }, trailingSlash: true }
    : {}),
};
export default nextConfig;
