-- Daybook cloud sync: run this once in your Supabase project's SQL editor.
-- It is safe to run again.
--
-- Every task, note, history entry and the synced settings live as one row each.
-- Rows are never deleted: a permanent delete becomes deleted = true, so every
-- device hears about it. Row-level security keeps each user to their own rows.

create table if not exists public.daybook_records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('task', 'note', 'activity', 'settings', 'secret')),
  id text not null,
  data jsonb,
  modified_at timestamptz not null,          -- when the row last changed on a device (last writer wins)
  deleted boolean not null default false,
  server_updated_at timestamptz not null default clock_timestamp(), -- what devices pull by
  primary key (user_id, kind, id)
);

create index if not exists daybook_records_pull on public.daybook_records (user_id, server_updated_at);

alter table public.daybook_records enable row level security;

-- Newer Supabase projects no longer give API roles access to new tables by
-- default. Signed-in users get exactly what sync needs; the policies below still
-- limit them to their own rows. Signed-out visitors get nothing.
revoke all on public.daybook_records from anon;
grant select, insert, update on public.daybook_records to authenticated;

drop policy if exists "own rows: read" on public.daybook_records;
create policy "own rows: read" on public.daybook_records
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "own rows: add" on public.daybook_records;
create policy "own rows: add" on public.daybook_records
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "own rows: change" on public.daybook_records;
create policy "own rows: change" on public.daybook_records
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Every write gets a fresh server time, so devices can ask for "everything since".
create or replace function public.daybook_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.server_updated_at := clock_timestamp();
  return new;
end;
$$;

drop trigger if exists daybook_touch on public.daybook_records;
create trigger daybook_touch before insert or update on public.daybook_records
  for each row execute function public.daybook_touch();

-- Push a batch of rows. A row only replaces one that is older; the function
-- returns the cloud's copy of every row it refused, so the device can merge it.
create or replace function public.daybook_push(rows jsonb)
returns setof public.daybook_records
language sql security invoker set search_path = '' as $$
  with incoming as (
    select * from jsonb_to_recordset(rows)
      as x(kind text, id text, data jsonb, modified_at timestamptz, deleted boolean)
  ),
  written as (
    insert into public.daybook_records (user_id, kind, id, data, modified_at, deleted)
    select auth.uid(), kind, id, data, modified_at, coalesce(deleted, false) from incoming
    on conflict (user_id, kind, id) do update
      set data = excluded.data, modified_at = excluded.modified_at, deleted = excluded.deleted
      where public.daybook_records.modified_at < excluded.modified_at
    returning 1
  )
  -- This reads the table as it was before the insert, which is what we want:
  -- the rows that were already newer than what this device sent.
  select r.* from public.daybook_records r
  join incoming i on r.kind = i.kind and r.id = i.id
  where r.user_id = auth.uid() and r.modified_at > i.modified_at;
$$;

revoke all on function public.daybook_push(jsonb) from public, anon;
grant execute on function public.daybook_push(jsonb) to authenticated;

-- Live updates: devices that are open hear about changes straight away.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'daybook_records'
  ) then
    alter publication supabase_realtime add table public.daybook_records;
  end if;
end;
$$;

-- Documents files (Onedesk 1.10.1 and later). Each account keeps its files in a private bucket,
-- in a folder named by its user id; nobody else can read or change them. Up to 25 MB a file.
insert into storage.buckets (id, name, public, file_size_limit)
values ('onedesk-files', 'onedesk-files', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = 26214400;

drop policy if exists "own files: read" on storage.objects;
create policy "own files: read" on storage.objects
  for select to authenticated
  using (bucket_id = 'onedesk-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "own files: add" on storage.objects;
create policy "own files: add" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'onedesk-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "own files: change" on storage.objects;
create policy "own files: change" on storage.objects
  for update to authenticated
  using (bucket_id = 'onedesk-files' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'onedesk-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "own files: delete" on storage.objects;
create policy "own files: delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'onedesk-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Passwords (Onedesk 1.11.0 and later) sync as kind 'secret'. Only scrambled text reaches the cloud: the logins
-- are sealed on the device with a key that only the master password (or the recovery key) opens.
alter table public.daybook_records drop constraint if exists daybook_records_kind_check;
alter table public.daybook_records add constraint daybook_records_kind_check
  check (kind in ('task', 'note', 'activity', 'settings', 'secret'));
