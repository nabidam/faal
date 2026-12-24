// Static endpoint: `/data/ghazals/<n>.json` — one DrawResponse per published ghazal.
import type { APIRoute, GetStaticPaths } from 'astro';
import { publishedRecords } from '../../../corpus/catalog';
import type { DrawResponse } from '../../../corpus/types';

export const getStaticPaths: GetStaticPaths = () =>
  publishedRecords.map((record) => ({
    params: { number: String(record.ghazal.number) },
    props: { record },
  }));

export const GET: APIRoute<{ record: DrawResponse }> = ({ props }) =>
  new Response(JSON.stringify(props.record), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
