/** @type {import('next').NextConfig} */
// The console is a set of client-side screens over the API, so it can be built
// as static files the same way the seller console is. Set NEXT_OUTPUT=export to
// produce that build; without it the app builds and runs as a normal Next
// server for local work.
//
// Hosting it needs one more step: it signs in with the API's httpOnly cookie,
// and the API and the console would sit on different sites, where that cookie is
// never sent. See docs/DEPLOY-RAILWAY.md.
const staticExport = process.env.NEXT_OUTPUT === "export";

const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@gari-go/ui-web", "@gari-go/shared"],
  ...(staticExport
    ? { output: "export", images: { unoptimized: true }, trailingSlash: true }
    : {}),
};
export default nextConfig;
