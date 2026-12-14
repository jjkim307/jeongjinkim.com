import type { SupabaseClient } from '@supabase/supabase-js';

export interface Auth {
  /** Resolves to the error message, or null on success. */
  signIn(email: string, password: string): Promise<string | null>;
  signOut(): Promise<void>;
  /** Calls cb with the current sign-in state and on every change; returns an unsubscribe function. */
  onChange(cb: (signedIn: boolean) => void): () => void;
}

export function supabaseAuth(client: SupabaseClient): Auth {
  return {
    async signIn(email, password) {
      const { error } = await client.auth.signInWithPassword({ email, password });
      return error ? error.message : null;
    },
    async signOut() {
      const { error } = await client.auth.signOut();
      if (error) throw new Error(error.message);
    },
    onChange(cb) {
      // Supabase fires INITIAL_SESSION on subscribe, so cb also gets the current state.
      const { data } = client.auth.onAuthStateChange((_event, session) => cb(session !== null));
      return () => data.subscription.unsubscribe();
    },
  };
}

/** For the local demo: always signed in. */
export function demoAuth(): Auth {
  return {
    signIn: () => Promise.resolve(null),
    signOut: () => Promise.resolve(),
    onChange(cb) {
      cb(true);
      return () => {};
    },
  };
}
