-- Table access for signed-in users. Newer Supabase projects no longer grant
-- this by default, so the Data API answers 403 without it. Row-level security
-- from 0001 still limits every query to the signed-in user's own rows;
-- the anonymous role stays without access.

grant select, insert, update, delete on areas to authenticated;
grant select, insert, update, delete on projects to authenticated;
grant select, insert, update, delete on entries to authenticated;
grant select, insert, update, delete on occurrences to authenticated;
