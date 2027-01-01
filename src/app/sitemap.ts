import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site-url";

/**
 * sitemap.xml: the checker page — the only public route (reports are not
 * stored, so there is nothing else to enumerate).
 */
export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
  ];
}
