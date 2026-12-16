// Bundles the calendar Edge Function into one file to paste into the
// Supabase dashboard's function editor. Output: dist-functions/calendar.js
import { build } from 'esbuild';

await build({
  entryPoints: ['supabase/functions/calendar/index.ts'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  outfile: 'dist-functions/calendar.js',
  external: ['@supabase/supabase-js'],
  legalComments: 'none',
});
console.log('wrote dist-functions/calendar.js');
