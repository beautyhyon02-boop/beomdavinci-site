-- 반별 수업료 체크표(공지 없이 회차 만들기) · 학부모 "수업료 미납 중" 확인 (대표 2026-12-06)

-- 공지 없이 다음 수업료 회차를 만든다: 그 반 재원생 모두에게 미납 칸 하나씩.
-- 회차 번호는 공지 기준 회차(#4 또는 공지 없음 → cycle_no+1, #1~#3 → cycle_no)와
-- 지금까지 가장 큰 회차(회차 줄·첫 수업료 칸 모두)+1 중 큰 쪽.
-- 공지 쪽 회차 셈(cycle_no)도 같이 따라오게 해서, 뒤에 #4 수업료 공지를 보내도 지난 회차로 되돌아가지 않는다.
create or replace function public.start_fee_round(p_class_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.classes;
  v_max int;
  v_seq int;
  v_round bigint;
  v_made int := 0;
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  select * into c from public.classes where id = p_class_id for update;
  if not found then raise exception 'no class'; end if;
  select max(x) into v_max from (
    select max(seq) x from public.fee_rounds where class_id = p_class_id
    union all select max(seq) from public.fee_charges where class_id = p_class_id) m;
  v_seq := greatest(c.cycle_no + case when c.notice_no in (0, 4) then 1 else 0 end, coalesce(v_max + 1, 0));
  insert into public.fee_rounds (class_id, seq) values (p_class_id, v_seq) returning id into v_round;
  insert into public.fee_charges (student_id, class_id, round_id, lessons, amount, seq)
    select s.id, p_class_id, v_round, 4, coalesce(s.fee_override, c.fee_amount), v_seq
      from public.students s
     where s.class_id = p_class_id and s.status = 'active'
       and not exists (select 1 from public.fee_charges f
                        where f.student_id = s.id and f.class_id = p_class_id and f.seq = v_seq);
  get diagnostics v_made = row_count;
  if v_made = 0 then raise exception 'nothing to bill'; end if; -- 빈 회차는 만들지 않음(전체 되돌림)
  update public.classes set cycle_no = greatest(cycle_no, v_seq - 1) where id = p_class_id;
  return jsonb_build_object('round_id', v_round, 'seq', v_seq, 'charges', v_made);
end;
$$;
revoke execute on function public.start_fee_round(bigint) from public, anon;
grant execute on function public.start_fee_round(bigint) to authenticated;

-- 학부모 확인: 반 코드가 맞은 뒤(Edge Function lesson-guide 안에서만) 학생 이름 + 어머니 전화 뒤 4자리로 그 학생만 찾는다.
-- 틀린 이름·번호는 반마다 1시간 10번까지 (같은 반 다른 집을 맞혀 보는 것을 막음).
create table public.family_attempts (
  id bigint generated always as identity primary key,
  class_id bigint not null,
  attempted_at timestamptz not null default now()
);
create index family_attempts_class on public.family_attempts (class_id, attempted_at);
alter table public.family_attempts enable row level security;
revoke all on public.family_attempts from public, anon, authenticated;
revoke all on sequence public.family_attempts_id_seq from public, anon, authenticated;
grant all on public.family_attempts to service_role;
grant all on sequence public.family_attempts_id_seq to service_role;

-- 돌려주는 값: 'unpaid'(입금 안 된 수업료가 있음, 금액 미정·면제 제외) / 'paid' / 'nomatch' / 'locked'
create or replace function public.parent_fee_status(p_class_id bigint, p_name text, p_phone4 text)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  v_sid bigint;
  v_name text := replace(btrim(coalesce(p_name, '')), ' ', '');
begin
  perform pg_advisory_xact_lock(7, p_class_id::int);
  if (select count(*) from public.family_attempts
       where class_id = p_class_id and attempted_at > now() - interval '1 hour') >= 10 then
    return 'locked';
  end if;
  if coalesce(p_phone4, '') ~ '^[0-9]{4}$' and v_name <> '' then
    select s.id into v_sid from public.students s
     where s.class_id = p_class_id and s.status = 'active'
       and replace(s.name, ' ', '') = v_name
       and right(s.mother_phone, 4) = p_phone4
     order by s.id limit 1;
  end if;
  if v_sid is null then
    insert into public.family_attempts (class_id) values (p_class_id);
    delete from public.family_attempts where attempted_at < now() - interval '1 day';
    return 'nomatch';
  end if;
  return case when exists (select 1 from public.fee_charges f
                            where f.student_id = v_sid and f.paid_on is null and f.amount > 0)
              then 'unpaid' else 'paid' end;
end;
$$;
revoke execute on function public.parent_fee_status(bigint, text, text) from public, anon, authenticated;
grant execute on function public.parent_fee_status(bigint, text, text) to service_role;
