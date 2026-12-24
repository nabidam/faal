// Generated sitemap covering `/`, `/درباره/`, `/ghazals/` and every published
// `/ghazal/<n>/` page. Replaces the former static `public/sitemap.xml`.
import type { APIRoute } from 'astro';
import { corpusDate, publishedRecords } from '../corpus/catalog';

const SITE = 'https://faal.navidam.ir';
const ABOUT_URL = `${SITE}/%D8%AF%D8%B1%D8%A8%D8%A7%D8%B1%D9%87/`;

function urlEntry(loc: string, lastmod: string, changefreq: string, priority: string): string {
  return [
    '  <url>',
    `    <loc>${loc}</loc>`,
    `    <lastmod>${lastmod}</lastmod>`,
    `    <changefreq>${changefreq}</changefreq>`,
    `    <priority>${priority}</priority>`,
    `    <xhtml:link rel="alternate" hreflang="fa-IR" href="${loc}" />`,
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${loc}" />`,
    '  </url>',
  ].join('\n');
}

export const GET: APIRoute = () => {
  const entries = [
    urlEntry(`${SITE}/`, '2026-12-24', 'weekly', '1.0'),
    urlEntry(ABOUT_URL, '2026-12-24', 'monthly', '0.5'),
    urlEntry(`${SITE}/ghazals/`, corpusDate, 'weekly', '0.8'),
    ...publishedRecords.map((record) =>
      urlEntry(
        `${SITE}/ghazal/${record.ghazal.number}/`,
        record.faal.reviewed,
        'monthly',
        '0.7',
      ),
    ),
  ];

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset',
    '  xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    '  xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...entries,
    '</urlset>',
    '',
  ].join('\n');

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
