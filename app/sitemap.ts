import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { COMPARISONS, PUBLIC_CARDS, cardSlug } from "@/lib/cardPages";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = SITE_URL;

  const pages: MetadataRoute.Sitemap = [
    { url: `${base}/cards`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.8 },
    ...PUBLIC_CARDS.map((c) => ({
      url: `${base}/cards/${cardSlug(c)}`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    ...COMPARISONS.map((c) => ({
      url: `${base}/compare/${c.slug}`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
  ];

  return [
    ...pages,
    {
      url: base,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 1,
    },
    {
      url: `${base}/browse`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${base}/optimize`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${base}/sandbox`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${base}/simulate`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${base}/wallet`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${base}/point-values`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${base}/login`,
      lastModified: new Date(),
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];
}
