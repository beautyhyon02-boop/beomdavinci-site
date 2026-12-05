-- 차시 안내를 과정(책)에 저장해 같은 과정의 반들이 함께 쓴다 (대표 2026-12-05)
-- 학부모에게는 진도 차시까지만 보인다. 반만의 안내(classes.lesson_notes)가 있으면 그 반에서는 그것이 먼저다.

create table public.course_guides (
  course_id bigint not null references public.courses(id) on delete cascade,
  step int not null check (step between 1 and 60),
  body text not null check (char_length(body) between 1 and 10000),
  updated_at timestamptz not null default now(),
  primary key (course_id, step)
);
alter table public.course_guides enable row level security;
create policy guides_admin_all on public.course_guides
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.course_guides from anon;
grant select, insert, update, delete on public.course_guides to authenticated;
grant all on public.course_guides to service_role;

-- 내용 없는 안내: 빈칸이거나 "12월 5일 #3차시" 한 줄뿐인 것
create or replace function public.is_blank_note(t text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(regexp_replace(t, '^\s+|\s+$', '', 'g'), '') = ''
      or regexp_replace(t, '^\s+|\s+$', '', 'g') ~ '^[0-9]{1,2}월\s*[0-9]{1,2}일\s*#[0-9]{1,2}차시$';
$$;

-- 지금 자료 옮기기: 과정마다 안내를 가장 많이 써 둔 반(같으면 진도가 앞선 반, 그다음 먼저 만든 반)의 글을 과정 안내로
with counts as (
  select c.id, c.course_id, c.current_step,
         (select count(*) from jsonb_each_text(c.lesson_notes) e(k, v)
           where k ~ '^[0-9]{1,2}$' and k::int between 1 and 60 and not public.is_blank_note(v)) as n
  from public.classes c
  where c.course_id is not null
), src as (
  select distinct on (course_id) id, course_id
  from counts where n > 0
  order by course_id, n desc, current_step desc, id
)
insert into public.course_guides (course_id, step, body)
select s.course_id, e.k::int, left(regexp_replace(e.v, '^\s+|\s+$', '', 'g'), 10000)
from src s
join public.classes c on c.id = s.id
cross join lateral jsonb_each_text(c.lesson_notes) e(k, v)
where e.k ~ '^[0-9]{1,2}$' and e.k::int between 1 and 60 and not public.is_blank_note(e.v);

-- 반 안내 정리: 내용 없는 것과 과정 안내와 똑같은 것은 지운다(과정 안내가 대신 보인다). 다른 글은 그 반만의 안내로 남긴다.
update public.classes c
set lesson_notes = coalesce((
  select jsonb_object_agg(e.k, e.v)
  from jsonb_each(c.lesson_notes) e(k, v)
  where not (
    jsonb_typeof(e.v) = 'string' and (
      public.is_blank_note(e.v #>> '{}')
      or exists (
        select 1 from public.course_guides g
        where g.course_id = c.course_id and g.step::text = e.k
          and g.body = regexp_replace(e.v #>> '{}', '^\s+|\s+$', '', 'g')
      )
    )
  )
), '{}'::jsonb);

-- 학부모 열람: 1차시 ~ 진도 차시까지만, 반만의 안내가 있으면 그것, 없으면 과정 안내
create or replace function public.get_lesson_notes(p_class_id bigint, p_code text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  c public.classes;
  fails int;
  fails_day int;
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
  select count(*) into fails_day from public.code_attempts
   where class_id = p_class_id and attempted_at > now() - interval '1 day';
  if fails_day >= 50 then
    return jsonb_build_object('status', 'locked');
  end if;
  if c.parent_code <> coalesce(p_code, '') then
    insert into public.code_attempts (class_id) values (p_class_id);
    delete from public.code_attempts where attempted_at < now() - interval '1 day';
    return jsonb_build_object('status', 'wrong');
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'notes', coalesce((
      select jsonb_object_agg(x.s::text, x.txt)
      from (
        select s,
               coalesce(
                 case when not public.is_blank_note(c.lesson_notes ->> s::text) then c.lesson_notes ->> s::text end,
                 g.body) as txt
        from generate_series(1, least(c.current_step, c.total_steps)) s
        left join public.course_guides g on g.course_id = c.course_id and g.step = s
      ) x
      where x.txt is not null
    ), '{}'::jsonb)
  );
end;
$$;
revoke execute on function public.get_lesson_notes(bigint, text) from public, anon, authenticated;
grant execute on function public.get_lesson_notes(bigint, text) to service_role;
