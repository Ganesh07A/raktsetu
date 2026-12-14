import type { MetadataRoute } from 'next';

const BASE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://raktsetu-six.vercel.app').replace(/\/$/, '');

const PUBLIC_PATHS: Array<{
  path: string;
  changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency'];
  priority: number;
}> = [
  { path: '', changeFrequency: 'daily', priority: 1.0 },
  { path: '/search', changeFrequency: 'daily', priority: 0.9 },
  { path: '/request', changeFrequency: 'daily', priority: 0.9 },
  { path: '/sos', changeFrequency: 'weekly', priority: 0.9 },
  { path: '/camps', changeFrequency: 'daily', priority: 0.8 },
  { path: '/donor/register', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/offline', changeFrequency: 'monthly', priority: 0.4 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [];

  for (const route of PUBLIC_PATHS) {
    const enUrl = `${BASE_URL}/en${route.path}`;
    const hiUrl = `${BASE_URL}/hi${route.path}`;

    entries.push({
      url: enUrl,
      lastModified: now,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
      alternates: {
        languages: {
          en: enUrl,
          hi: hiUrl,
        },
      },
    });

    entries.push({
      url: hiUrl,
      lastModified: now,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
      alternates: {
        languages: {
          en: enUrl,
          hi: hiUrl,
        },
      },
    });
  }

  return entries;
}
