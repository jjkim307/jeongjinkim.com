-- Core schema for the task manager at /tasks.
-- Paste once into the Supabase SQL editor on an empty project.
-- Every row belongs to the signed-in user: user_id defaults to auth.uid(),
-- and row-level security limits each table to the owner's rows.

create table areas (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users,
  name text not null,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table projects (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users,
  area_id uuid not null references areas,
  name text not null,
  position integer not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table entries (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users,
  project_id uuid not null references projects,
  kind text not null check (kind in ('todo', 'waiting', 'date')),
  text text not null,
  note text,
  start_day date not null,
  end_day date,
  day_time time,
  hard boolean not null default false,
  closed_on date,
  repeat_weekdays smallint[],
  repeat_until date,
  created_at timestamptz not null default now(),
  check (end_day is null or end_day >= start_day)
);

create index entries_user_start on entries (user_id, start_day);

create table occurrences (
  entry_id uuid not null references entries on delete cascade,
  day date not null,
  user_id uuid not null default auth.uid() references auth.users,
  status text not null check (status in ('done', 'missed', 'replaced')),
  created_at timestamptz not null default now(),
  primary key (entry_id, day)
);

alter table areas enable row level security;
alter table projects enable row level security;
alter table entries enable row level security;
alter table occurrences enable row level security;

create policy owner_only on areas
  to authenticated
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy owner_only on projects
  to authenticated
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy owner_only on entries
  to authenticated
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy owner_only on occurrences
  to authenticated
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- The anonymous role gets no access at all; only signed-in users reach the tables.
revoke all on areas from anon;
revoke all on projects from anon;
revoke all on entries from anon;
revoke all on occurrences from anon;
