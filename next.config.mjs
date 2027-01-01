/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            // Permissions-Policy is the only baseline header not already set:
            // vercel.json carries X-Frame-Options (DENY), X-Content-Type-Options
            // (nosniff) and Referrer-Policy (strict-origin-when-cross-origin),
            // and the platform adds HSTS on its domains. Duplicating those here
            // would emit repeated response headers. CSP deliberately omitted.
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};
export default nextConfig;
