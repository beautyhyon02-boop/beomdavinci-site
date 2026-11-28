create table public.lesson_photos (
  id bigint generated always as identity primary key,
  class_id bigint not null references public.classes(id) on delete cascade,
  step int not null check (step between 1 and 60),
  path text not null unique,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index lesson_photos_class_step on public.lesson_photos (class_id, step);
alter table public.lesson_photos enable row level security;
create policy photos_admin_all on public.lesson_photos for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.lesson_photos from anon;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lesson-photos', 'lesson-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

create policy lesson_photos_admin_select on storage.objects
  for select to authenticated using (bucket_id = 'lesson-photos' and public.is_admin());
create policy lesson_photos_admin_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'lesson-photos' and public.is_admin());
create policy lesson_photos_admin_delete on storage.objects
  for delete to authenticated using (bucket_id = 'lesson-photos' and public.is_admin());

create table public.photo_consents (
  id bigint generated always as identity primary key,
  class_id bigint not null references public.classes(id) on delete cascade,
  student_name text not null check (char_length(student_name) between 1 and 30),
  consent_version text not null check (char_length(consent_version) between 1 and 20),
  created_at timestamptz not null default now(),
  unique (class_id, student_name, consent_version)
);
alter table public.photo_consents enable row level security;
create policy consents_admin_all on public.photo_consents for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.photo_consents from anon;
