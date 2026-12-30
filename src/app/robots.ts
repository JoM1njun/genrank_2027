import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://genrank2027.vercel.app";
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/gap/", "/gaps/", "/artifact/"],
        disallow: ["/api/"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
