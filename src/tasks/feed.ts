import type { SupabaseClient } from '@supabase/supabase-js';

// The secret address of the calendar feed. One token per owner; a new token
// replaces the old one, which turns the old address off.

export interface Feed {
  /** The current link, or null if none was made yet. */
  get(): Promise<string | null>;
  /** Makes a new link, turning off the old one. */
  renew(): Promise<string>;
}

export function newToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** webcal:// makes a click open Apple Calendar's subscribe dialog. */
export function feedUrl(supabaseUrl: string, token: string): string {
  return `${supabaseUrl.replace(/^https?:\/\//, 'webcal://').replace(/\/$/, '')}/functions/v1/calendar?token=${token}`;
}

export function supabaseFeed(client: SupabaseClient, supabaseUrl: string): Feed {
  return {
    async get() {
      const { data, error } = await client.from('calendar_feeds').select('token').limit(1);
      if (error) throw new Error(error.message);
      const token = (data as { token: string }[] | null)?.[0]?.token;
      return token ? feedUrl(supabaseUrl, token) : null;
    },
    async renew() {
      const token = newToken();
      const { error } = await client.from('calendar_feeds').upsert({ token }, { onConflict: 'user_id' });
      if (error) throw new Error(error.message);
      return feedUrl(supabaseUrl, token);
    },
  };
}

/** For the demo and tests: a link kept in memory. */
export function memoryFeed(): Feed {
  let url: string | null = null;
  return {
    get: () => Promise.resolve(url),
    renew: () => Promise.resolve((url = feedUrl('https://demo.invalid', newToken()))),
  };
}
