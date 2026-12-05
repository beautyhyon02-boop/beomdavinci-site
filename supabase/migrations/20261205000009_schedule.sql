-- 2단계: 수업 날짜와 달력 — 시작일, 공휴일, 반별 휴강·보강·공휴일 수업, 휴강 없는 달 확인 (설계서 9절)

alter table public.classes add column start_date date;

create table public.holidays (
  date date primary key,
  name text not null check (char_length(name) between 1 and 30)
);

create table public.class_days (
  id bigint generated always as identity primary key,
  class_id bigint references public.classes(id) on delete cascade,
  date date not null,
  kind text not null check (kind in ('off', 'extra', 'on')),
  created_at timestamptz not null default now(),
  check (class_id is not null or kind = 'off')
);
create unique index class_days_one on public.class_days (class_id, date) where class_id is not null;
create unique index class_days_all on public.class_days (date) where class_id is null;

create table public.break_checks (
  month text primary key check (month ~ '^[0-9]{4}-[0-9]{2}$'),
  created_at timestamptz not null default now()
);

alter table public.holidays enable row level security;
alter table public.class_days enable row level security;
alter table public.break_checks enable row level security;
create policy holidays_admin_all on public.holidays for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy class_days_admin_all on public.class_days for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy break_checks_admin_all on public.break_checks for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.holidays, public.class_days, public.break_checks from anon;
revoke all on sequence public.class_days_id_seq from anon;
grant select, insert, update, delete on public.holidays, public.class_days, public.break_checks to authenticated;
grant usage, select on sequence public.class_days_id_seq to authenticated;
grant all on public.holidays, public.class_days, public.break_checks to service_role;
grant all on sequence public.class_days_id_seq to service_role;

-- 홈페이지용: 보이는 반의 시작일과 날짜 바뀜, 앞뒤 400일 공휴일 (학생·금액 없음)
create or replace function public.list_public_schedule()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'classes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'start_date', to_char(c.start_date, 'YYYY-MM-DD'),
        'days', coalesce((
          select jsonb_agg(jsonb_build_object('date', to_char(d.date, 'YYYY-MM-DD'), 'kind', d.kind) order by d.date)
          from public.class_days d
          where d.class_id = c.id or d.class_id is null), '[]'::jsonb)))
      from public.classes c
      where c.is_visible and c.start_date is not null), '[]'::jsonb),
    'holidays', coalesce((
      select jsonb_object_agg(to_char(h.date, 'YYYY-MM-DD'), h.name)
      from public.holidays h
      where h.date between current_date - 400 and current_date + 400), '{}'::jsonb));
$$;
revoke execute on function public.list_public_schedule() from public;
grant execute on function public.list_public_schedule() to anon, authenticated;

-- 공휴일: 우주항공청 월력요항(2027)·관보/인사혁신처 보도(2026 노동절·제헌절 신설)로 대조함.
-- 2026-09-28 은 추석 연휴에 일요일이 없어 대체공휴일이 아니므로 넣지 않음.
insert into public.holidays (date, name) values
('2026-01-01','신정'),('2026-02-16','설날 연휴'),('2026-02-17','설날 연휴'),('2026-02-18','설날 연휴'),
('2026-03-01','삼일절'),('2026-03-02','대체공휴일'),('2026-05-01','노동절'),('2026-05-05','어린이날'),
('2026-05-24','부처님오신날'),('2026-05-25','대체공휴일'),('2026-06-03','지방선거일'),('2026-06-06','현충일'),
('2026-07-17','제헌절'),('2026-08-15','광복절'),('2026-08-17','대체공휴일'),
('2026-09-24','추석 연휴'),('2026-09-25','추석 연휴'),('2026-09-26','추석 연휴'),
('2026-10-03','개천절'),('2026-10-05','대체공휴일'),('2026-10-09','한글날'),('2026-12-25','성탄절'),
('2027-01-01','신정'),('2027-02-06','설날 연휴'),('2027-02-07','설날 연휴'),('2027-02-08','설날 연휴'),
('2027-02-09','대체공휴일'),('2027-03-01','삼일절'),('2027-05-01','노동절'),('2027-05-03','대체공휴일'),
('2027-05-05','어린이날'),('2027-05-13','부처님오신날'),('2027-06-06','현충일'),
('2027-07-17','제헌절'),('2027-07-19','대체공휴일'),('2027-08-15','광복절'),('2027-08-16','대체공휴일'),
('2027-09-14','추석 연휴'),('2027-09-15','추석 연휴'),('2027-09-16','추석 연휴'),
('2027-10-03','개천절'),('2027-10-04','대체공휴일'),('2027-10-09','한글날'),('2027-10-11','대체공휴일'),
('2027-12-25','성탄절'),('2027-12-27','대체공휴일');
