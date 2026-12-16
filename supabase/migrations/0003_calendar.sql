-- Calendar feed. Run once in the Supabase SQL editor, after 0001 and 0002.
--
-- entries.in_calendar: the entry's own "Show in calendar" choice; null uses the default.
-- calendar_feeds: one secret token per owner. The feed address carries it;
-- making a new link replaces it, which turns the old address off.
-- calendar_feed(token): the only way in without signing in. It returns the
-- owner's projects, entries, and occurrences for a valid token and nothing
-- otherwise; the server function turns that into the calendar file.

alter table entries add column in_calendar boolean;

create table calendar_feeds (
  user_id uuid primary key default auth.uid() references auth.users,
  token text not null unique check (length(token) >= 32),
  created_at timestamptz not null default now()
);

alter table calendar_feeds enable row level security;

create policy owner_only on calendar_feeds
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on calendar_feeds to authenticated;

create function calendar_feed(feed_token text)
returns json
language sql
stable
security definer
set search_path = public
as $$
  with owner as (
    select user_id from calendar_feeds where token = feed_token and length(feed_token) >= 32
  )
  select case when not exists (select 1 from owner) then null else json_build_object(
    'projects', coalesce((
      select json_agg(json_build_object('id', p.id, 'area_id', p.area_id, 'name', p.name, 'position', p.position, 'archived', p.archived))
      from projects p where p.user_id = (select user_id from owner)), '[]'::json),
    'entries', coalesce((
      select json_agg(e.*) from (
        select id, project_id, kind, text, note, start_day, end_day, day_time, hard, closed_on,
               repeat_weekdays, repeat_until, in_calendar
        from entries where user_id = (select user_id from owner)) e), '[]'::json),
    'occurrences', coalesce((
      select json_agg(json_build_object('entry_id', o.entry_id, 'day', o.day, 'status', o.status))
      from occurrences o where o.user_id = (select user_id from owner)), '[]'::json)
  ) end
$$;

revoke execute on function calendar_feed(text) from public;
grant execute on function calendar_feed(text) to anon, authenticated;
