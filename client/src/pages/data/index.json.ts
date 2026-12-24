// Static endpoint: `/data/index.json` — the list of published ghazal numbers.
import type { APIRoute } from 'astro';
import { corpusDate, corpusSchema, publishedNumbers } from '../../corpus/catalog';

export const GET: APIRoute = () => {
  const payload = {
    schema: corpusSchema,
    corpus: corpusDate,
    numbers: publishedNumbers,
  };
  return new Response(JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
