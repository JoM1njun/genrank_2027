import type { MetadataRoute } from "next";
import {
  listArtifactIds,
  listAvailableGapWeeks,
} from "@/lib/server/snapshot-store";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://genrank2027.vercel.app";
  const weeks = listAvailableGapWeeks();
  const artifactIds = listArtifactIds();
  const now = new Date();

  const entries: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${baseUrl}/gap/nmk/latest`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.9,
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

  for (const id of artifactIds) {
    entries.push({
      url: `${baseUrl}/artifact/${encodeURIComponent(id)}`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.75,
    });
  }

  return entries;
}
