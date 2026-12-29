import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://one-artifact.vercel.app";
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/gap/", "/gaps/"],
        disallow: ["/api/"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
