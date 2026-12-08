alter table public.books
 add column if not exists updated_at timestamptz not null default now();

create table if not exists public.book_photos (
 user_id uuid not null references auth.users(id) on delete cascade,
 book_id uuid not null references public.books(id) on delete cascade,
 slot text not null check (slot in ('front','back','pages','spine','defect')),
 object_path text not null,
 removed boolean not null default false,
 width integer not null check (width > 0),
 height integer not null check (height > 0),
 saved_at timestamptz not null default now(),
 primary key (user_id, book_id, slot),
 unique (object_path)
);
create index if not exists book_photos_book_id on public.book_photos(book_id);

alter table public.book_photos enable row level security;
revoke all on table public.book_photos from anon;
grant select, insert, update, delete on table public.book_photos to authenticated;

create policy "read own book photos" on public.book_photos
 for select to authenticated using ((select auth.uid()) = user_id);
create policy "insert own book photos" on public.book_photos
 for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "update own book photos" on public.book_photos
 for update to authenticated using ((select auth.uid()) = user_id)
 with check ((select auth.uid()) = user_id);
create policy "delete own book photos" on public.book_photos
 for delete to authenticated using ((select auth.uid()) = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('book-photos', 'book-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do update set
 public = excluded.public,
 file_size_limit = excluded.file_size_limit,
 allowed_mime_types = excluded.allowed_mime_types;

create policy "read own stored book photos" on storage.objects
 for select to authenticated
 using (bucket_id = 'book-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "insert own stored book photos" on storage.objects
 for insert to authenticated
 with check (bucket_id = 'book-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "update own stored book photos" on storage.objects
 for update to authenticated
 using (bucket_id = 'book-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
 with check (bucket_id = 'book-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "delete own stored book photos" on storage.objects
 for delete to authenticated
 using (bucket_id = 'book-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
