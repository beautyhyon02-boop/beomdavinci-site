-- 2단계: 원생 명단 · 공지 번호 #1~#4 · 수업료 회차와 입금 확인 (설계서 2026-12-05)

alter table public.classes
  add column fee_amount int check (fee_amount is null or fee_amount between 0 and 10000000),
  add column fee_block_id bigint references public.notice_blocks(id) on delete set null,
  add column notice_no int not null default 0 check (notice_no between 0 and 4),
  add column cycle_no int not null default 0 check (cycle_no >= 0),
  add column count_from_roster boolean not null default false;

alter table public.sent_notices
  add column notice_no int check (notice_no is null or notice_no between 1 and 4),
  add column with_fee boolean not null default false;

create table public.students (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 30),
  school text not null default '' check (char_length(school) <= 40),
  grade text not null default '' check (char_length(grade) <= 20),
  mother_phone text not null default '' check (mother_phone = '' or mother_phone ~ '^01[0-9]{8,9}$'),
  cash_receipt_no text not null default '' check (cash_receipt_no = '' or cash_receipt_no ~ '^[0-9]{8,20}$'),
  class_id bigint references public.classes(id) on delete set null,
  fee_override int check (fee_override is null or fee_override between 0 and 10000000),
  memo text not null default '' check (char_length(memo) <= 500),
  status text not null default 'active' check (status in ('active', 'left')),
  joined_on date,
  left_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index students_class on public.students (class_id);

create table public.fee_rounds (
  id bigint generated always as identity primary key,
  class_id bigint not null references public.classes(id) on delete restrict,
  seq int not null check (seq >= 0),
  sent_notice_id bigint references public.sent_notices(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (class_id, seq)
);

create table public.fee_charges (
  id bigint generated always as identity primary key,
  student_id bigint not null references public.students(id) on delete cascade,
  class_id bigint references public.classes(id) on delete set null,
  round_id bigint references public.fee_rounds(id) on delete cascade,
  lessons int not null default 4 check (lessons between 1 and 4),
  amount int check (amount is null or amount between 0 and 10000000),
  paid_on date,
  seq int check (seq is null or seq >= 0), -- 이 칸이 맡는 수업료 회차 (같은 반·같은 회차 칸은 하나만)
  created_at timestamptz not null default now(),
  unique (student_id, round_id)
);
create index fee_charges_student on public.fee_charges (student_id);

alter table public.students enable row level security;
alter table public.fee_rounds enable row level security;
alter table public.fee_charges enable row level security;
create policy students_admin_all on public.students for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy rounds_admin_all on public.fee_rounds for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy charges_admin_all on public.fee_charges for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.students, public.fee_rounds, public.fee_charges from anon;
revoke all on sequence public.students_id_seq, public.fee_rounds_id_seq, public.fee_charges_id_seq from anon;
grant select, insert, update, delete on public.students, public.fee_rounds, public.fee_charges to authenticated;
grant all on public.students, public.fee_rounds, public.fee_charges to service_role;

-- 명단으로 인원 세기: 켜진 반은 저장할 때마다 재원생 수로 맞춘다
create or replace function public.classes_roster_count()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.count_from_roster then
    new.enrolled := (select count(*) from public.students s where s.class_id = new.id and s.status = 'active');
  end if;
  return new;
end;
$$;
create trigger classes_roster_count
  before insert or update on public.classes
  for each row execute function public.classes_roster_count();

create or replace function public.students_touch_class()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op <> 'INSERT' then
    update public.classes set updated_at = now() where id = old.class_id and count_from_roster;
  end if;
  if tg_op <> 'DELETE' then
    update public.classes set updated_at = now() where id = new.class_id and count_from_roster;
    return new;
  end if;
  return old;
end;
$$;
create trigger students_touch_class
  after insert or update or delete on public.students
  for each row execute function public.students_touch_class();

-- updated_at 은 before update 트리거로 채운다 (after 트리거에서는 new 를 바꿔도 소용없다)
create or replace function public.students_before_write()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger students_before_write
  before update on public.students
  for each row execute function public.students_before_write();

-- 공지 기록: 공지 남기기 + 번호·회차 넘기기 + (수업료를 넣었으면) 회차와 학생별 칸 만들기를 한 번에
create or replace function public.record_notice(
  p_class_id bigint, p_book_step int, p_notice_no int, p_body text, p_with_fee boolean, p_resend boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.classes;
  v_sent bigint;
  v_round bigint;
  v_seq int;
  v_made int := 0;
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  if p_notice_no is null or p_notice_no not between 1 and 4 then raise exception 'bad notice no'; end if;
  select * into c from public.classes where id = p_class_id for update;
  if not found then raise exception 'no class'; end if;

  insert into public.sent_notices (class_id, step, body, notice_no, with_fee)
  values (p_class_id, p_book_step, p_body, p_notice_no, coalesce(p_with_fee, false))
  returning id into v_sent;

  if not coalesce(p_resend, false) then
    update public.classes
       set notice_no = p_notice_no,
           cycle_no = cycle_no + case when p_notice_no = 1 then 1 else 0 end
     where id = p_class_id
    returning * into c;
  end if;

  if coalesce(p_with_fee, false) then
    v_seq := c.cycle_no + case when p_notice_no = 4 then 1 else 0 end;
    insert into public.fee_rounds (class_id, seq, sent_notice_id) values (p_class_id, v_seq, v_sent)
      on conflict (class_id, seq) do nothing;
    select id into v_round from public.fee_rounds where class_id = p_class_id and seq = v_seq;
    -- 같은 반·같은 회차 칸이 이미 있는 학생(중간에 들어와 첫 수업료를 낸 학생 등)은 건너뛴다
    insert into public.fee_charges (student_id, class_id, round_id, lessons, amount, seq)
      select s.id, p_class_id, v_round, 4, coalesce(s.fee_override, c.fee_amount), v_seq
        from public.students s
       where s.class_id = p_class_id and s.status = 'active'
         and not exists (select 1 from public.fee_charges f
                          where f.student_id = s.id and f.class_id = p_class_id and f.seq = v_seq)
      on conflict (student_id, round_id) do nothing;
    get diagnostics v_made = row_count;
  end if;

  return jsonb_build_object('sent_id', v_sent, 'round_id', v_round, 'charges', v_made,
                            'notice_no', c.notice_no, 'cycle_no', c.cycle_no);
end;
$$;
revoke execute on function public.record_notice(bigint, int, int, text, boolean, boolean) from public, anon;
grant execute on function public.record_notice(bigint, int, int, text, boolean, boolean) to authenticated;

create or replace function public.cancel_fee_round(p_round_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  perform 1 from public.fee_rounds where id = p_round_id for update;
  perform 1 from public.fee_charges where round_id = p_round_id for update;
  if exists (select 1 from public.fee_charges where round_id = p_round_id and paid_on is not null) then
    raise exception 'paid';
  end if;
  delete from public.fee_rounds where id = p_round_id;
end;
$$;
revoke execute on function public.cancel_fee_round(bigint) from public, anon;
grant execute on function public.cancel_fee_round(bigint) to authenticated;
