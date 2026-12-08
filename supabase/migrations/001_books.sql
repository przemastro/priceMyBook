create table if not exists public.books (
 id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(length(trim(title)) > 0),
 details jsonb not null default '{}'::jsonb check(jsonb_typeof(details)='object'),
 created_at timestamptz not null default now()
);
alter table public.books enable row level security;
create index if not exists books_user_id on public.books(user_id);
revoke all on table public.books from anon;
grant select, insert, update, delete on table public.books to authenticated;
create policy "read own books" on public.books for select to authenticated using ((select auth.uid()) = user_id);
create policy "insert own books" on public.books for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "update own books" on public.books for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own books" on public.books for delete to authenticated using ((select auth.uid()) = user_id);
