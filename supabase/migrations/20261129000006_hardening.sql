-- 최종 검토 반영: 하루 코드 입력 상한, 차시 안내 서버 병합 저장, 명시 권한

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
    'notes', coalesce(
      (select jsonb_object_agg(k, v) from jsonb_each(c.lesson_notes) as e(k, v)
        where case when k ~ '^[0-9]{1,2}$' then k::int between 1 and c.total_steps else false end),
      '{}'::jsonb)
  );
end;
$$;
revoke execute on function public.get_lesson_notes(bigint, text) from public, anon, authenticated;
grant execute on function public.get_lesson_notes(bigint, text) to service_role;

create or replace function public.set_lesson_note(p_class_id bigint, p_step int, p_text text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'not admin'; end if;
  if p_step < 1 or p_step > 60 then raise exception 'bad step'; end if;
  update public.classes set lesson_notes = lesson_notes || jsonb_build_object(p_step::text, coalesce(p_text, ''))
    where id = p_class_id returning lesson_notes into result;
  return result;
end; $$;
revoke execute on function public.set_lesson_note(bigint, int, text) from public, anon;
grant execute on function public.set_lesson_note(bigint, int, text) to authenticated;

-- 새 Supabase 프로젝트는 자동 권한 부여가 없으므로 명시한다(행 제한은 RLS가 그대로 담당)
grant select, insert, update, delete on public.classes, public.courses, public.course_snippets,
  public.notice_blocks, public.sent_notices, public.lesson_photos, public.photo_consents to authenticated;
grant select, update, delete on public.consult_requests to authenticated;
grant insert (student_name, school, grade, mother_phone) on public.consult_requests to authenticated;
grant select on public.admins to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.list_public_classes() to anon, authenticated;
grant execute on function public.reset_code_attempts(bigint) to authenticated;
