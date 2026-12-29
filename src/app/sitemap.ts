import type { MetadataRoute } from "next";
import { listAvailableGapWeeks } from "@/lib/server/snapshot-store";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://one-artifact.vercel.app";
  const weeks = listAvailableGapWeeks();
  const now = new Date();

  const entries: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 1,
    },
  ];

  for (const week of weeks) {
    entries.push(
      {
        url: `${baseUrl}/gap/nmk/${week}`,
        lastModified: now,
        changeFrequency: "weekly",
        priority: 0.9,
      },
      {
        url: `${baseUrl}/gaps/${week}`,
        lastModified: now,
        changeFrequency: "weekly",
        priority: 0.8,
      }
    );
  }

  return entries;
}
