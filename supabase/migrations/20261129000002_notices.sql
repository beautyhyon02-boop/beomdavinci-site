create table public.courses (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);

alter table public.classes
  add column course_id bigint references public.courses(id) on delete set null,
  add column fee_every int check (fee_every is null or fee_every between 1 and 60);

create table public.course_snippets (
  id bigint generated always as identity primary key,
  course_id bigint not null references public.courses(id) on delete cascade,
  step int not null check (step between 1 and 60),
  kind text not null check (kind in ('now', 'next', 'prep')),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index course_snippets_course_step on public.course_snippets (course_id, step);

create table public.notice_blocks (
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 1 and 40),
  body text not null check (char_length(body) between 1 and 1000),
  is_fee boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table public.sent_notices (
  id bigint generated always as identity primary key,
  class_id bigint not null references public.classes(id) on delete cascade,
  step int not null check (step between 1 and 60),
  body text not null,
  created_at timestamptz not null default now()
);
create index sent_notices_class on public.sent_notices (class_id, created_at desc);

alter table public.courses enable row level security;
alter table public.course_snippets enable row level security;
alter table public.notice_blocks enable row level security;
alter table public.sent_notices enable row level security;
create policy courses_admin_all on public.courses for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy snippets_admin_all on public.course_snippets for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy blocks_admin_all on public.notice_blocks for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy sent_admin_all on public.sent_notices for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.courses, public.course_snippets, public.notice_blocks, public.sent_notices from anon;
