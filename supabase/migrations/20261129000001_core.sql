create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
create policy admins_read_self on public.admins
  for select to authenticated using (user_id = auth.uid());

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
grant execute on function public.is_admin() to authenticated;

create table public.classes (
  id bigint generated always as identity primary key,
  day text not null default '',
  time text not null default '',
  type text not null default '',
  title text not null default '',
  subtitle text not null default '',
  curriculum text[] not null default '{}',
  total_steps int not null default 9 check (total_steps between 1 and 60),
  current_step int not null default 0 check (current_step >= 0),
  capacity int check (capacity is null or capacity >= 0),
  enrolled int not null default 0 check (enrolled >= 0),
  is_visible boolean not null default true,
  sort_order int not null default 0,
  parent_code text not null check (parent_code ~ '^[0-9]{4}$'),
  lesson_notes jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint current_within_total check (current_step <= total_steps)
);

create or replace function public.classes_before_write()
returns trigger language plpgsql as $$
begin
  if new.current_step > new.total_steps then
    new.current_step := new.total_steps;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger classes_before_write
  before insert or update on public.classes
  for each row execute function public.classes_before_write();

alter table public.classes enable row level security;
create policy classes_admin_all on public.classes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.classes from anon;

create or replace function public.list_public_classes()
returns table (
  id bigint, day text, "time" text, type text, title text, subtitle text,
  curriculum text[], total_steps int, current_step int,
  capacity int, enrolled int, sort_order int
)
language sql stable security definer set search_path = public as $$
  select c.id, c.day, c.time, c.type, c.title, c.subtitle, c.curriculum,
         c.total_steps, c.current_step, c.capacity, c.enrolled, c.sort_order
  from public.classes c
  where c.is_visible
  order by c.sort_order, c.id;
$$;
grant execute on function public.list_public_classes() to anon, authenticated;

create table public.code_attempts (
  id bigint generated always as identity primary key,
  class_id bigint not null references public.classes(id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index code_attempts_class_time on public.code_attempts (class_id, attempted_at);
alter table public.code_attempts enable row level security;
revoke all on public.code_attempts from anon, authenticated;

create or replace function public.get_lesson_notes(p_class_id bigint, p_code text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  c public.classes;
  fails int;
begin
  select * into c from public.classes where id = p_class_id and is_visible;
  if not found then
    return jsonb_build_object('status', 'wrong');
  end if;
  perform pg_advisory_xact_lock(p_class_id);
  select count(*) into fails from public.code_attempts
   where class_id = p_class_id and attempted_at > now() - interval '1 hour';
  if fails >= 20 then
    return jsonb_build_object('status', 'locked');
  end if;
  if c.parent_code <> coalesce(p_code, '') then
    insert into public.code_attempts (class_id) values (p_class_id);
    delete from public.code_attempts where attempted_at < now() - interval '1 day';
    return jsonb_build_object('status', 'wrong');
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'notes', coalesce(
      (select jsonb_object_agg(k, v) from jsonb_each(c.lesson_notes) as e(k, v)
        where case when k ~ '^[0-9]{1,2}$' then k::int between 1 and c.total_steps else false end),
      '{}'::jsonb)
  );
end;
$$;
grant execute on function public.get_lesson_notes(bigint, text) to anon, authenticated;

create or replace function public.reset_code_attempts(p_class_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not admin';
  end if;
  delete from public.code_attempts where class_id = p_class_id;
end;
$$;
revoke execute on function public.reset_code_attempts(bigint) from public, anon;
grant execute on function public.reset_code_attempts(bigint) to authenticated;

create table public.consult_requests (
  id bigint generated always as identity primary key,
  student_name text not null check (char_length(student_name) between 1 and 30),
  school text not null check (char_length(school) between 1 and 40),
  grade text not null check (char_length(grade) between 1 and 20),
  mother_phone text not null check (mother_phone ~ '^01[0-9]{8,9}$'),
  contacted boolean not null default false,
  contacted_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.consult_requests enable row level security;
create policy consult_public_insert on public.consult_requests
  for insert to anon, authenticated with check (contacted = false and contacted_at is null);
create policy consult_admin_read on public.consult_requests
  for select to authenticated using (public.is_admin());
create policy consult_admin_update on public.consult_requests
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy consult_admin_delete on public.consult_requests
  for delete to authenticated using (public.is_admin());
revoke all on public.consult_requests from anon;
grant insert (student_name, school, grade, mother_phone) on public.consult_requests to anon;
