import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Public values set at build time. When either is missing the app runs as a local demo.
export const SUPABASE_URL: string | undefined =
  (import.meta.env.PUBLIC_SUPABASE_URL as string | undefined) || undefined;
export const SUPABASE_ANON_KEY: string | undefined =
  (import.meta.env.PUBLIC_SUPABASE_ANON_KEY as string | undefined) || undefined;
export const isConfigured: boolean = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let client: SupabaseClient | null = null;

/** The shared Supabase client, or null when not configured. The session persists in the browser. */
export function getClient(): SupabaseClient | null {
  if (!isConfigured) return null;
  client ??= createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!);
  return client;
}
