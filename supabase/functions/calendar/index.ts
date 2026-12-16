// Supabase Edge Function "calendar": serves the calendar feed that Apple
// Calendar subscribes to, at /functions/v1/calendar?token=SECRET.
// Deploy with JWT verification off (Calendar cannot sign in); the secret
// token is the lock, checked by the calendar_feed database function.
// Bundled into one file for the dashboard editor by scripts/build_calendar_function.mjs.

import { addDays, todayIn } from '../../../src/tasks/dates';
import { toIcs } from '../../../src/tasks/calendar';
import { rowToEntry, rowToOccurrence, rowToProject, type EntryRow, type OccurrenceRow, type ProjectRow } from '../../../src/tasks/store/supabase';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const TIME_ZONE = 'America/Chicago';

Deno.serve(async (req) => {
  const token = new URL(req.url).searchParams.get('token') ?? '';
  if (token.length < 32) return new Response('Not found', { status: 404 });
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !key) return new Response('Not configured', { status: 500 });

  const res = await fetch(`${url}/rest/v1/rpc/calendar_feed`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ feed_token: token }),
  });
  if (!res.ok) return new Response('Feed unavailable', { status: 502 });
  const data = (await res.json()) as { projects: ProjectRow[]; entries: EntryRow[]; occurrences: OccurrenceRow[] } | null;
  if (!data) return new Response('Not found', { status: 404 });

  const now = new Date();
  const ics = toIcs(
    {
      areas: [],
      projects: data.projects.map(rowToProject),
      entries: data.entries.map(rowToEntry),
      occurrences: data.occurrences.map(rowToOccurrence),
    },
    { timeZone: TIME_ZONE, now, since: addDays(todayIn(TIME_ZONE, now), -180) },
  );
  return new Response(ics, {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=300' },
  });
});
