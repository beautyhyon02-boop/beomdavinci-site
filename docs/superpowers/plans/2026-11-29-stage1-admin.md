# 1단계 — 반·진도·정원 관리 + 차시 공지 저장소·사진 + 상담 신청 + 밝은 디자인 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 범어다빈치스쿨 공개 홈페이지의 반 정보·진도·정원·상담 신청을 Supabase에 저장하고, 원장님 전용 `/admin`에서 반을 관리하고, 책(과정)별로 저장된 멘트를 골라 차시 공지를 만들고, 수업 사진을 올리면 그 반 학부모만 코드로 볼 수 있게 한다.

**Architecture:** 빌드 도구 없는 정적 사이트(Vercel) 그대로. 브라우저에서 ES module로 supabase-js(CDN)를 불러 Supabase에 직접 붙는다. 공개 반 목록은 보안 함수 `list_public_classes`, 학부모 안내·사진은 Edge Function `lesson-guide`(코드 확인·입력 횟수 제한·사진 임시 주소)로만 나간다. 나머지 표와 사진 보관함은 RLS로 관리자만. 순수 계산은 `js/logic.js`로 빼서 `node --test`로 검사한다.

**Tech Stack:** HTML/CSS/바닐라 JS(ES modules), `@supabase/supabase-js@2.49.4`(브라우저: jsdelivr `+esm`, Edge Function: `npm:`), Supabase(Postgres·Auth·RLS·Storage·Edge Functions), Supabase CLI `npx supabase@2.104.0`, Node 24 `node:test`, Pretendard v1.3.9, Vercel 정적 배포.

**Spec:** `docs/superpowers/specs/2026-11-29-stage1-admin-design.md`

## Global Constraints

- 저장소 `C:\Users\beaut\OneDrive\바탕 화면\beomdavinci-site`, 작업 가지 `stage1-admin`. **`main`에 직접 올리지 않는다**(main = 실제 사이트). GitHub 저장소는 **공개**이므로 계좌번호·비밀번호·service_role 키·학생 정보를 어떤 파일에도 쓰지 않는다.
- 빌드 단계·루트 `package.json` 추가 금지. Node 24는 `.js`의 ESM 문법을 자동 인식.
- 외부 스크립트는 정확한 버전만: `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm`, `npm:@supabase/supabase-js@2.49.4`, Pretendard `https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css`.
- 페이지에 들어가는 키는 Supabase URL과 **legacy anon public key(JWT, `eyJ`로 시작)** 뿐.
- 화면에 넣는 DB 값은 전부 `escapeHtml`을 거친다.
- 색·굵기: 바탕 `#E6F5EE`, 포인트 `#1E8A5C`, 진한 포인트 `#13704A`, 카드 `#FFFFFF`, 테두리 `#B9E2CD`, 글씨 `#0B2A1E`, 보조 글씨 `#2F5444`, 구분 배지 진초록 바탕 흰 글씨, 남은 자리 배지 `#FFD98A`/`#5C3A00`. 본문 굵기 500, 제목·요일·차시 번호·버튼 800. 흐릿한 회색 글씨 금지.
- 상담 신청 칸은 학생 이름·학교·학년·어머니 연락처 4개만.
- 전체 차시 1~60. 줄이면 현재 차시를 새 전체 차시로 낮추고, 안내·사진·멘트는 지우지 않는다.
- 정원이 비면(null) 남은 자리 배지 없음. 남은 자리 0이면 "마감".
- 학부모 코드: 반마다 최근 1시간 틀린 입력 20번이면 1시간 잠금(맞는 코드도 거절), 관리자 [코드 잠금 풀기].
- 공지 꼴: `{M월 D일} #{N}차시` / 빈 줄 / `{이번 시간} {다음 시간}` / `▪️준비물: …` / 체크한 수강 안내문 한 줄씩.
- 수업료 안내(`notice_blocks.is_fee`)는 반의 `fee_every`로 나누어떨어지는 차시에 자동 체크.
- 사진: 한 번에 최대 10장, 긴 변 1600px JPEG(품질 0.82), 비공개 보관함 `lesson-photos`, 학부모용 임시 주소 1시간.
- 초상권 동의: 처음 코드 입력 때 학생 이름 + 동의 체크 필수, Edge Function이 서버에서 확인(`consent_required`), 기록 `photo_consents`, 동의 버전 `2026-11-29`.
- 문구 말투: 학부모 화면 "~습니다/~해 주세요", 관리자 화면 짧게 "저장했어요".
- 마우스 올림(hover)으로만 보이는 정보 금지(태블릿).
- Windows: `python3` 없음 → `python -X utf8`. Bash heredoc에 역슬래시 넣지 말 것.
- 원장님 비밀번호·DB 비밀번호·Supabase 로그인 토큰은 Claude가 입력하지 않는다. GitHub push는 원장님 승인 뒤에만.

## 파일 구조

| 파일 | 할 일 |
|---|---|
| `js/logic.js` (새) | 순수 함수 |
| `tests/logic.test.js` (새) | 순수 함수 테스트 |
| `supabase/migrations/20261129000001_core.sql` (새) | 관리자·반·코드 시도·상담 |
| `supabase/migrations/20261129000002_notices.sql` (새) | 과정·멘트·수강 안내문·보낸 공지 |
| `supabase/migrations/20261129000003_photos.sql` (새) | 사진 표·보관함·보관함 권한 |
| `supabase/migrations/20261129000004_seed.sql` (새) | 지금 5개 반, 과정, 수업료 안내 틀 |
| `supabase/functions/lesson-guide/index.ts` (새) | 학부모 코드 확인 → 안내 + 사진 임시 주소 |
| `js/config.js` (새) | URL·anon key |
| `tests/rls.test.js` (새) | 실제 Supabase에 anon으로 권한 확인 |
| `css/theme.css` (새) | 공용 색·글꼴·버튼·입력칸·배지 |
| `index.html` (수정) | 새 스타일, 문구, 옛 스크립트 → `js/public.js` |
| `js/public.js` (새) | 반 카드·학부모 코드·사진·상담 신청 |
| `admin.html` (새) | 관리자 틀·스타일 |
| `js/admin.js` (새) | 로그인·탭·반 관리·상담 |
| `js/admin-library.js` (새) | 공지 저장소 탭 |
| `js/admin-compose.js` (새) | 공지 만들기 탭 + 사진 |
| `js/admin-common.js` (새) | 관리자 공용: `sb`, `toast`, `fail`, `state` |
| 다빈치스쿨 쪽 `.claude/launch.json` | 로컬 미리보기 서버 |

---

### Task 1: 순수 로직 모듈 (TDD)

**Files:** Create `js/logic.js`, Test `tests/logic.test.js`

**Interfaces — Produces:**
- `MAX_STEPS = 60`, `MAX_PHOTOS_PER_UPLOAD = 10`
- `escapeHtml(str: any): string`
- `seatsBadge(capacity: number|null, enrolled: number): null | { text: string, full: boolean }`
- `stepStateText(current: number, total: number): string`
- `resizeTotal(current: number, total: number, delta: number): { total: number, current: number }`
- `normalizePhone(value: any): string`, `formatPhone(digits: string): string`
- `validateConsult(input): { value: {student_name, school, grade, mother_phone}, errors: {[field]: string} }`
- `koreanDate(d: Date): string` → `"11월 27일"`
- `feeDue(step: number, every: number|null): boolean`
- `composeNotice({ dateText, step, now, next, prep, blocks: string[] }): string`
- `fitSize(w: number, h: number, max: number): { w: number, h: number }`
- `randomParentCode(used: Set<string>): string`

- [ ] **Step 1: 실패하는 테스트** — `tests/logic.test.js`

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_STEPS, MAX_PHOTOS_PER_UPLOAD, escapeHtml, seatsBadge, stepStateText, resizeTotal,
  normalizePhone, formatPhone, validateConsult, koreanDate, feeDue, composeNotice, fitSize, randomParentCode
} from '../js/logic.js';

test('상수', () => {
  assert.equal(MAX_STEPS, 60);
  assert.equal(MAX_PHOTOS_PER_UPLOAD, 10);
});

test('escapeHtml', () => {
  assert.equal(escapeHtml(`<b a="x">'&`), '&lt;b a=&quot;x&quot;&gt;&#39;&amp;');
  assert.equal(escapeHtml(null), '');
});

test('seatsBadge', () => {
  assert.equal(seatsBadge(null, 3), null);
  assert.equal(seatsBadge(undefined, 0), null);
  assert.deepEqual(seatsBadge(8, 6), { text: '2자리 남음', full: false });
  assert.deepEqual(seatsBadge(8, 8), { text: '마감', full: true });
  assert.deepEqual(seatsBadge(8, 10), { text: '마감', full: true });
});

test('stepStateText', () => {
  assert.equal(stepStateText(0, 9), '개강 전');
  assert.equal(stepStateText(3, 11), '3/11차시 진행');
});

test('resizeTotal', () => {
  assert.deepEqual(resizeTotal(3, 9, 2), { total: 11, current: 3 });
  assert.deepEqual(resizeTotal(9, 9, -1), { total: 8, current: 8 });
  assert.deepEqual(resizeTotal(0, 1, -1), { total: 1, current: 0 });
  assert.deepEqual(resizeTotal(5, MAX_STEPS, 1), { total: MAX_STEPS, current: 5 });
});

test('전화번호', () => {
  assert.equal(normalizePhone('010-1234 5678'), '01012345678');
  assert.equal(formatPhone('01012345678'), '010-1234-5678');
  assert.equal(formatPhone('0111234567'), '011-123-4567');
});

test('validateConsult 정상', () => {
  const r = validateConsult({ student_name: ' 홍길동 ', school: '범어초', grade: '초5', mother_phone: '010-1234-5678' });
  assert.deepEqual(r.errors, {});
  assert.deepEqual(r.value, { student_name: '홍길동', school: '범어초', grade: '초5', mother_phone: '01012345678' });
});
test('validateConsult 빈 칸·잘못된 번호·길이', () => {
  const a = validateConsult({ student_name: '', school: '', grade: '', mother_phone: '02-123' });
  assert.deepEqual(Object.keys(a.errors).sort(), ['grade', 'mother_phone', 'school', 'student_name']);
  const b = validateConsult({ student_name: '가'.repeat(31), school: '가'.repeat(41), grade: '가'.repeat(21), mother_phone: '01012345678' });
  assert.deepEqual(Object.keys(b.errors).sort(), ['grade', 'school', 'student_name']);
});

test('koreanDate', () => {
  assert.equal(koreanDate(new Date(2026, 10, 27)), '11월 27일');
});

test('feeDue', () => {
  assert.equal(feeDue(4, 4), true);
  assert.equal(feeDue(8, 4), true);
  assert.equal(feeDue(5, 4), false);
  assert.equal(feeDue(0, 4), false);
  assert.equal(feeDue(4, null), false);
});

test('composeNotice 보내 주신 공지 꼴', () => {
  const text = composeNotice({
    dateText: '11월 27일', step: 4,
    now: '이번시간에는 설문 문항을 만들어 보았습니다.',
    next: '다음시간에는 설문지 완성하기 입니다.',
    prep: '설문지 실습을 위해 노트북 준비해주세요.',
    blocks: ['▪️수업료 안내: 4차시가 끝났습니다.', '  ']
  });
  assert.equal(text,
    '11월 27일 #4차시\n\n이번시간에는 설문 문항을 만들어 보았습니다. 다음시간에는 설문지 완성하기 입니다.\n▪️준비물: 설문지 실습을 위해 노트북 준비해주세요.\n▪️수업료 안내: 4차시가 끝났습니다.');
});
test('composeNotice 빈 칸은 줄을 만들지 않음', () => {
  assert.equal(composeNotice({ dateText: '1월 2일', step: 1, now: '', next: '', prep: '', blocks: [] }), '1월 2일 #1차시');
});

test('fitSize', () => {
  assert.deepEqual(fitSize(4000, 3000, 1600), { w: 1600, h: 1200 });
  assert.deepEqual(fitSize(3000, 4000, 1600), { w: 1200, h: 1600 });
  assert.deepEqual(fitSize(800, 600, 1600), { w: 800, h: 600 });
});

test('randomParentCode', () => {
  const used = new Set(['1234']);
  for (let i = 0; i < 200; i++) {
    const c = randomParentCode(used);
    assert.match(c, /^\d{4}$/);
    assert.notEqual(c, '1234');
  }
});
```

- [ ] **Step 2: 실패 확인** — Run: `cd "/c/Users/beaut/OneDrive/바탕 화면/beomdavinci-site" && node --test tests/` → Expected: FAIL (`js/logic.js` 없음)

- [ ] **Step 3: 구현** — `js/logic.js`

```js
export const MAX_STEPS = 60;
export const MAX_PHOTOS_PER_UPLOAD = 10;

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function seatsBadge(capacity, enrolled) {
  if (capacity === null || capacity === undefined || capacity === '') return null;
  const left = Math.max(Number(capacity) - Number(enrolled || 0), 0);
  return left === 0 ? { text: '마감', full: true } : { text: `${left}자리 남음`, full: false };
}

export function stepStateText(current, total) {
  return current <= 0 ? '개강 전' : `${current}/${total}차시 진행`;
}

export function resizeTotal(current, total, delta) {
  const nextTotal = Math.min(MAX_STEPS, Math.max(1, total + delta));
  return { total: nextTotal, current: Math.min(current, nextTotal) };
}

export function normalizePhone(value) {
  return String(value ?? '').replace(/\D/g, '');
}

export function formatPhone(p) {
  const d = normalizePhone(p);
  return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
}

const LIMITS = { student_name: 30, school: 40, grade: 20 };
const LABELS = { student_name: '학생 이름', school: '학교', grade: '학년' };

export function validateConsult(input) {
  const value = {
    student_name: String(input.student_name ?? '').trim(),
    school: String(input.school ?? '').trim(),
    grade: String(input.grade ?? '').trim(),
    mother_phone: normalizePhone(input.mother_phone)
  };
  const errors = {};
  for (const key of Object.keys(LIMITS)) {
    if (!value[key]) errors[key] = `${LABELS[key]}을(를) 입력해 주세요.`;
    else if (value[key].length > LIMITS[key]) errors[key] = `${LABELS[key]}은(는) ${LIMITS[key]}자 이내로 입력해 주세요.`;
  }
  if (!/^01\d{8,9}$/.test(value.mother_phone)) errors.mother_phone = '휴대폰 번호를 정확히 입력해 주세요.';
  return { value, errors };
}

export function koreanDate(d) {
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

export function feeDue(step, every) {
  return Number.isInteger(every) && every > 0 && step > 0 && step % every === 0;
}

export function composeNotice({ dateText, step, now, next, prep, blocks }) {
  const lines = [`${dateText} #${step}차시`, ''];
  const body = [now, next].map(s => String(s ?? '').trim()).filter(Boolean).join(' ');
  if (body) lines.push(body);
  const p = String(prep ?? '').trim();
  if (p) lines.push(`▪️준비물: ${p}`);
  for (const b of blocks || []) {
    const t = String(b ?? '').trim();
    if (t) lines.push(t);
  }
  return lines.join('\n').trimEnd();
}

export function fitSize(w, h, max) {
  const scale = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * scale), h: Math.round(h * scale) };
}

export function randomParentCode(used) {
  for (let i = 0; i < 500; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    if (!used.has(code)) return code;
  }
  throw new Error('사용 가능한 코드가 없습니다');
}
```

- [ ] **Step 4: 통과 확인** — `node --test tests/` → 전부 PASS
- [ ] **Step 5: Commit**

```bash
git add js/logic.js tests/logic.test.js
git commit -m "feat: 화면 계산 로직(남은 자리·차시·상담 검사·공지 조립·사진 크기) + 테스트"
```

---

### Task 2: 데이터베이스 마이그레이션 파일

**Files:** Create 4개 마이그레이션(위 표)

**Interfaces — Produces (DB):**
- 표 `admins(user_id)`, `classes(id, day, time, type, title, subtitle, curriculum text[], total_steps, current_step, capacity null, enrolled, is_visible, sort_order, parent_code, lesson_notes jsonb, course_id null, fee_every null, updated_at)`, `code_attempts(id, class_id, attempted_at)`, `consult_requests(id, student_name, school, grade, mother_phone, contacted, contacted_at, created_at)`, `courses(id, name, created_at)`, `course_snippets(id, course_id, step, kind 'now'|'next'|'prep', body, created_at)`, `notice_blocks(id, title, body, is_fee, sort_order, created_at)`, `sent_notices(id, class_id, step, body, created_at)`, `lesson_photos(id, class_id, step, path, sort_order, created_at)`
- RPC `is_admin() → boolean`, `list_public_classes() → setof(id, day, time, type, title, subtitle, curriculum, total_steps, current_step, capacity, enrolled, sort_order)`, `get_lesson_notes(p_class_id bigint, p_code text) → jsonb {status:'ok', notes} | {status:'wrong'} | {status:'locked'}`, `reset_code_attempts(p_class_id bigint) → void`(관리자만)
- Storage 보관함 `lesson-photos`(비공개, image/jpeg, 5MB)

- [ ] **Step 1: `supabase/migrations/20261129000001_core.sql`**

```sql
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
        where k ~ '^[0-9]+$' and k::int between 1 and c.total_steps),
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
grant insert on public.consult_requests to anon;
```

- [ ] **Step 2: `supabase/migrations/20261129000002_notices.sql`**

```sql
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
```

- [ ] **Step 3: `supabase/migrations/20261129000003_photos.sql`**

```sql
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
  consent_version text not null,
  created_at timestamptz not null default now(),
  unique (class_id, student_name, consent_version)
);
alter table public.photo_consents enable row level security;
create policy consents_admin_all on public.photo_consents for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.photo_consents from anon;
```

- [ ] **Step 4: `supabase/migrations/20261129000004_seed.sql`** (지금 사이트 5개 반 그대로, 코드 1201~1205, 정원 비움, 과정은 반 제목으로, 수업료 4차시마다, 수업료 안내 틀은 계좌 없이)

```sql
insert into public.classes (day, time, type, title, subtitle, curriculum, total_steps, current_step, capacity, enrolled, sort_order, parent_code, fee_every) values
('수요일', '오후 7시', '초등탐구', '왜 세계의 절반은 굶주리나',
 '독서연계 인문 탐구반 · 세계 식량 불평등을 중심으로 질문을 확장하는 수업',
 array['책의 핵심 문제의식을 이해하고 식량 불평등의 구조를 파악합니다.','자료 읽기와 토론을 통해 원인과 대안을 비교합니다.','탐구노트와 보고서 형식으로 생각을 정리합니다.'],
 9, 3, null, 0, 1, '1201', 4),
('금요일', '오후 7시', '초등탐구', '평균의 종말',
 '독서연계 인문 탐구반 · 개인화 시대의 사고 전환과 자기 이해를 돕는 수업',
 array['평균과 개별성의 개념을 사례 중심으로 이해합니다.','나에게 맞는 학습 방식과 강점을 언어로 표현해 봅니다.','읽기-토론-쓰기 흐름으로 사고력을 구조화합니다.'],
 9, 1, null, 0, 2, '1202', 4),
('토요일', '오전 10시', '중등탐구', 'AGI, 천사인가 악마인가?',
 '독서연계 자연 탐구반 · AI의 미래를 과학과 윤리 관점에서 다루는 수업',
 array['인공지능과 AGI의 개념을 기초부터 이해합니다.','기술 발전의 장점과 위험 요소를 찬반 토론으로 정리합니다.','미래 사회 변화에 대한 주제탐구 보고서로 확장합니다.'],
 9, 0, null, 0, 3, '1203', 4),
('토요일', '오후 2시', '중등탐구', '경제학의 역사',
 '독서연계 인문 탐구반 · 경제 개념이 시대마다 어떻게 발전했는지 살펴보는 수업',
 array['시대별 경제사상과 주요 개념의 흐름을 이해합니다.','책과 사례를 연결해 경제 개념이 어떻게 형성되었는지 정리합니다.','설명형 글쓰기와 발표 훈련으로 사고를 표현합니다.'],
 9, 0, null, 0, 4, '1204', 4),
('토요일', '오후 5시', '중등탐구', '생명공학 DNA',
 '교과탐구반 · 유전공학과 생명과학의 핵심 개념을 교과와 연결하는 수업',
 array['DNA, 유전자, 생명공학 기초 개념을 정확히 이해합니다.','교과 개념과 실제 사례를 연결해 심화 탐구를 진행합니다.','수행평가형 보고서와 발표 주제로 확장해 봅니다.'],
 9, 0, null, 0, 5, '1205', 4);

insert into public.courses (name) select title from public.classes order by sort_order;
update public.classes c set course_id = co.id from public.courses co where co.name = c.title;

insert into public.notice_blocks (title, body, is_fee, sort_order) values
('수업료 안내', '▪️수업료 안내: 이번 차시로 수업료 납부 시기가 되었습니다. (계좌·금액은 관리자 화면 [공지 저장소]에서 고쳐 주세요)', true, 1);
```

- [ ] **Step 5: 시드 문구 확인** — Run: `for t in "왜 세계의 절반은 굶주리나" "평균의 종말" "AGI, 천사인가 악마인가?" "경제학의 역사" "생명공학 DNA"; do grep -c "$t" index.html supabase/migrations/20261129000004_seed.sql; done` → 각 제목 두 파일 모두 1 이상. 그리고 `grep -rnE "[0-9]{3}-[0-9]{2}-[0-9]{6}" supabase/` → 결과 없음(계좌번호 없음).
- [ ] **Step 6: Commit**

```bash
git add supabase/migrations
git commit -m "feat(db): 반·상담·공지 저장소·사진 표, RLS, 코드 입력 제한, 첫 데이터"
```

---

### Task 3: Supabase 프로젝트 연결 (원장님과 함께) + 권한 검사

**Files:** Create `js/config.js`, `tests/rls.test.js`, (CLI가 만드는) `supabase/config.toml`

**Interfaces — Produces:** `js/config.js` → `export const SUPABASE_URL: string; export const SUPABASE_ANON_KEY: string;`

- [ ] **Step 1: [원장님] Supabase 새 프로젝트** — supabase.com → New project → 이름 `beomdavinci-site`, 지역 Northeast Asia (Seoul), DB 비밀번호는 원장님이 정해 따로 보관.
- [ ] **Step 2: [원장님] 새 가입 끄기** — Authentication → Sign In / Providers → "Allow new users to sign up" OFF.
- [ ] **Step 3: [원장님] CLI 로그인·연결·적용** — PowerShell에서 직접:

```powershell
cd "C:\Users\beaut\OneDrive\바탕 화면\beomdavinci-site"
npx supabase@2.104.0 login
npx supabase@2.104.0 init
npx supabase@2.104.0 link --project-ref <프로젝트 ref>
npx supabase@2.104.0 db push
```
Expected: 마이그레이션 4개 적용. (`init`이 묻는 VS Code/IntelliJ 설정은 N.)

- [ ] **Step 4: `js/config.js`** — Project Settings → API Keys → **Legacy API keys**의 `anon` `public`(eyJ…) 값.

```js
export const SUPABASE_URL = 'https://<ref>.supabase.co';
export const SUPABASE_ANON_KEY = '<legacy anon public key>';
```

- [ ] **Step 5: 권한 검사 테스트** — `tests/rls.test.js`

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../js/config.js';

const H = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' };
const rest = (path, init = {}) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers || {}) } });
const rpc = (name, body = {}) => rest(`rpc/${name}`, { method: 'POST', body: JSON.stringify(body) });

async function assertNoRows(path) {
  const res = await rest(path);
  const body = await res.json();
  assert.ok(!res.ok || (Array.isArray(body) && body.length === 0), `${path}: ${JSON.stringify(body)}`);
}

for (const t of ['classes', 'consult_requests', 'courses', 'course_snippets', 'notice_blocks', 'sent_notices', 'lesson_photos', 'code_attempts', 'admins', 'photo_consents']) {
  test(`anon은 ${t}를 못 읽는다`, () => assertNoRows(`${t}?select=*`));
}

test('공개 목록에는 코드·안내·과정이 없다', async () => {
  const res = await rpc('list_public_classes');
  assert.equal(res.status, 200);
  const rows = await res.json();
  assert.ok(rows.length > 0);
  for (const r of rows) {
    for (const k of ['parent_code', 'lesson_notes', 'course_id', 'fee_every']) assert.ok(!(k in r), k);
    assert.ok(r.total_steps >= 1);
  }
});

test('틀린 코드면 wrong', async () => {
  const [first] = await (await rpc('list_public_classes')).json();
  const res = await rpc('get_lesson_notes', { p_class_id: first.id, p_code: '0000' });
  const body = await res.json();
  assert.ok(['wrong', 'locked'].includes(body.status));
  assert.ok(!('notes' in body));
});

test('anon은 잠금 풀기를 못 부른다', async () => {
  const res = await rpc('reset_code_attempts', { p_class_id: 1 });
  assert.ok(!res.ok);
});

test('맞는 코드면 ok(환경변수 있을 때만)', { skip: !process.env.TEST_CLASS_ID }, async () => {
  const res = await rpc('get_lesson_notes', { p_class_id: Number(process.env.TEST_CLASS_ID), p_code: process.env.TEST_CODE });
  const body = await res.json();
  assert.equal(body.status, 'ok');
  assert.equal(typeof body.notes, 'object');
});

test('잘못된 번호의 상담 신청은 거절', async () => {
  const res = await rest('consult_requests', { method: 'POST', body: JSON.stringify({ student_name: '검사', school: '검사', grade: '검사', mother_phone: '123' }) });
  assert.ok(!res.ok);
});

test('anon은 연락 완료로 넣을 수 없다', async () => {
  const res = await rest('consult_requests', { method: 'POST', body: JSON.stringify({ student_name: '검사', school: '검사', grade: '검사', mother_phone: '01000000000', contacted: true }) });
  assert.ok(!res.ok);
});

test('anon은 사진 보관함 목록을 못 본다', async () => {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/list/lesson-photos`, { method: 'POST', headers: H, body: JSON.stringify({ prefix: '' }) });
  const body = await res.json();
  assert.ok(!res.ok || (Array.isArray(body) && body.length === 0), JSON.stringify(body));
});
```

- [ ] **Step 6: 실행** — `node --test tests/` → 전부 PASS, 1개 SKIP. FAIL이면 **새** 마이그레이션 파일로 고쳐 `db push`(이미 적용된 파일은 고치지 않음).
- [ ] **Step 7: [원장님] 관리자 계정** — Authentication → Users → Add user → Create new user(이메일·비밀번호 원장님 입력, Auto Confirm 체크). SQL Editor:

```sql
insert into public.admins (user_id) select id from auth.users where email = '<원장님 관리자 이메일>';
select count(*) from public.admins;  -- 1
```

- [ ] **Step 8: Commit**

```bash
git add js/config.js tests/rls.test.js supabase/config.toml
git commit -m "feat: Supabase 연결 설정과 권한 검사 테스트"
```

---

### Task 4: 진한 민트 테마 + Pretendard (공개 페이지 모양만)

**Files:** Create `css/theme.css`; Modify `index.html`(head meta, `<style>` 블록 전체, 학원 소개 인라인 색, 상담 안내 문구)

**Interfaces — Produces:** 토큰 `--primary --primary-strong --primary-soft --primary-faint --bg --card --line --text --sub --muted --seat-bg --seat-text --full-bg --full-text --danger --danger-soft --shadow --radius --focus --safe-bottom --maxw`, 클래스 `.wrap .btn .btn-ghost .btn-dark .btn-danger .card .field .hint .error .badge .b-type .b-seat .b-full`

- [ ] **Step 1: `css/theme.css`**

```css
@import url('https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css');

:root {
  --primary: #1E8A5C;
  --primary-strong: #13704A;
  --primary-soft: #D3ECDF;
  --primary-faint: #EEF8F3;
  --bg: #E6F5EE;
  --card: #FFFFFF;
  --line: #B9E2CD;
  --text: #0B2A1E;
  --sub: #2F5444;
  --muted: #3F6B57;
  --seat-bg: #FFD98A;
  --seat-text: #5C3A00;
  --full-bg: #E4E2DA;
  --full-text: #3A3936;
  --danger: #B3261E;
  --danger-soft: #FBE4E2;
  --shadow: 0 6px 20px rgba(11, 42, 30, 0.08);
  --radius: 18px;
  --focus: 0 0 0 3px rgba(30, 138, 92, 0.35);
  --safe-bottom: calc(82px + env(safe-area-inset-bottom));
  --maxw: 780px;
}

* { margin: 0; padding: 0; box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
html { scroll-behavior: smooth; }
body {
  font-family: 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', system-ui, sans-serif;
  background: var(--bg); color: var(--text); line-height: 1.6; font-weight: 500;
}
a, button, input, textarea, select { font: inherit; }
a { color: inherit; text-decoration: none; }
button { border: none; background: none; cursor: pointer; color: inherit; }
input, textarea, select { outline: none; }
:focus-visible { box-shadow: var(--focus); border-radius: 12px; }
.wrap { width: min(calc(100% - 28px), var(--maxw)); margin: 0 auto; }

.btn, .btn-ghost, .btn-dark, .btn-danger {
  min-height: 48px; border-radius: 13px; padding: 12px 16px; font-weight: 800;
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  transition: transform .18s ease, background .18s ease;
}
.btn { background: var(--primary); color: #fff; }
.btn-ghost { background: #fff; color: var(--primary-strong); border: 1.5px solid var(--line); }
.btn-dark { background: #FEE500; color: #3C1E1E; }
.btn-danger { background: var(--danger-soft); color: var(--danger); }
.btn:disabled, .btn-ghost:disabled { opacity: .55; cursor: default; }
.btn:active, .btn-ghost:active, .btn-dark:active, .btn-danger:active { transform: scale(0.98); }

.card { background: var(--card); border: 1.5px solid var(--line); border-radius: var(--radius); padding: 18px; box-shadow: var(--shadow); }

.field { margin-top: 14px; }
.field label { display: block; margin-bottom: 6px; font-size: 14px; color: var(--text); font-weight: 800; }
.field input, .field textarea, .field select {
  width: 100%; padding: 14px; border-radius: 14px; background: #fff; color: var(--text);
  font-size: 16px; font-weight: 500; border: 1.5px solid var(--line);
}
.field textarea { min-height: 110px; resize: vertical; line-height: 1.6; }
.hint { margin-top: 6px; font-size: 13px; color: var(--sub); line-height: 1.7; }
.error { margin-top: 6px; font-size: 13px; color: var(--danger); font-weight: 700; }

.badge { display: inline-flex; align-items: center; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 800; }
.b-type { background: var(--primary-strong); color: #fff; }
.b-seat { background: var(--seat-bg); color: var(--seat-text); }
.b-full { background: var(--full-bg); color: var(--full-text); }

@media (prefers-reduced-motion: reduce) {
  * { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
}
```

- [ ] **Step 2: `index.html` head** — `theme-color`를 `#E6F5EE`로, description 교체, `<style>` 앞에 `<link rel="stylesheet" href="/css/theme.css" />`.

```html
<meta name="theme-color" content="#E6F5EE" />
<meta name="description" content="범어다빈치스쿨 탐구보고서 전문 학원. 반별 커리큘럼, 진행 차시, 남은 자리, 상담 신청을 안내합니다." />
```

- [ ] **Step 3: `index.html`의 `<style>…</style>` 전체 교체**

```html
<style>
  body { padding-bottom: var(--safe-bottom); }
  .skip-link { position: absolute; left: 12px; top: -100px; z-index: 3000; background: #fff; color: var(--text); padding: 10px 14px; border-radius: 10px; font-weight: 800; }
  .skip-link:focus { top: 12px; }

  .hero { padding: calc(34px + env(safe-area-inset-top)) 0 22px; background: var(--primary-faint); border-bottom: 1.5px solid var(--line); }
  .hero .eng { color: var(--primary-strong); font-size: 12px; font-weight: 800; letter-spacing: .09em; margin-bottom: 6px; }
  .hero h1 { font-size: 30px; line-height: 1.28; letter-spacing: -.03em; font-weight: 800; }
  .hero p.lead { margin-top: 12px; color: var(--sub); font-size: 15px; line-height: 1.72; }
  .hero-actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 16px; }

  .notice { margin-top: 14px; background: var(--card); border: 1.5px solid var(--line); border-left: 5px solid var(--primary); border-radius: 0 12px 12px 0; padding: 12px 14px; font-size: 14px; color: var(--text); display: flex; gap: 8px; align-items: flex-start; }
  .notice strong { color: var(--primary-strong); white-space: nowrap; font-weight: 800; }

  .section { padding-top: 26px; }
  .section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
  .section-title { font-size: 19px; font-weight: 800; letter-spacing: -.01em; display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
  .section-head .section-title { margin-bottom: 0; }
  .section-desc { font-size: 14px; color: var(--sub); margin-bottom: 14px; line-height: 1.72; }
  .grid { display: grid; gap: 12px; }

  .pill-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  .pill { display: inline-flex; align-items: center; padding: 8px 11px; border-radius: 999px; background: var(--primary-soft); color: var(--primary-strong); font-size: 13px; font-weight: 800; }

  .course-card { background: var(--card); border: 1.5px solid var(--line); border-radius: 18px; padding: 18px; box-shadow: var(--shadow); }
  .course-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 10px; flex-wrap: wrap; }
  .course-badges { display: flex; gap: 6px; flex-wrap: wrap; }
  .time-tag { font-size: 14px; color: var(--primary-strong); font-weight: 800; }
  .course-card h3 { font-size: 19px; line-height: 1.35; letter-spacing: -.02em; font-weight: 800; }
  .course-card .sub { margin-top: 6px; color: var(--sub); font-size: 14px; line-height: 1.7; }
  .course-card ul { list-style: none; margin-top: 12px; display: grid; gap: 8px; }
  .course-card li { padding-left: 14px; position: relative; font-size: 14px; line-height: 1.7; }
  .course-card li::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--primary); position: absolute; left: 0; top: 10px; }

  .dots-header { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 14px 0 10px; }
  .dots-title { font-size: 14px; font-weight: 800; }
  .dots-state { font-size: 13px; color: var(--sub); font-weight: 700; }
  .dots-grid { display: flex; gap: 8px; flex-wrap: wrap; }
  .dot { width: 38px; height: 38px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 800; border: 2.5px solid transparent; }
  .dot.done { background: var(--primary); color: #fff; }
  .dot.current { background: #fff; color: var(--primary-strong); border-color: var(--primary); }
  .dot.wait { background: var(--primary-soft); color: var(--muted); }
  .step-chip { display: inline-flex; align-items: center; padding: 6px 12px; border-radius: 999px; background: var(--primary-soft); color: var(--primary-strong); font-size: 13px; font-weight: 800; margin-top: 10px; }
  .guide-note { margin-top: 10px; font-size: 13px; color: var(--sub); line-height: 1.65; }
  .load-error { text-align: center; }
  .load-error p { color: var(--sub); font-size: 15px; margin-bottom: 12px; }

  .program-card { padding: 16px; border-radius: 16px; background: var(--card); border: 1.5px solid var(--line); }
  .program-card h3 { font-size: 16px; margin-bottom: 8px; font-weight: 800; }
  .program-card p { color: var(--sub); font-size: 14px; line-height: 1.72; }

  .roadmap { display: grid; gap: 10px; }
  .road-item { display: grid; grid-template-columns: 42px 1fr; gap: 12px; align-items: start; background: var(--card); border: 1.5px solid var(--line); border-radius: 16px; padding: 14px; }
  .step-no { width: 42px; height: 42px; border-radius: 14px; background: var(--primary-strong); color: #fff; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; }
  .road-item h3 { font-size: 16px; margin-bottom: 6px; font-weight: 800; }
  .road-item p { font-size: 14px; color: var(--sub); line-height: 1.7; }

  .cta-card { background: var(--primary-soft); border: 1.5px solid var(--line); border-radius: 18px; padding: 20px; }
  .cta-card h2 { font-size: 22px; line-height: 1.35; letter-spacing: -.03em; font-weight: 800; }
  .cta-card p { margin-top: 10px; color: var(--sub); font-size: 15px; line-height: 1.72; }

  .faq details { background: var(--card); border: 1.5px solid var(--line); border-radius: 16px; padding: 16px; margin-bottom: 10px; }
  .faq summary { list-style: none; cursor: pointer; font-weight: 800; }
  .faq summary::-webkit-details-marker { display: none; }
  .faq p { margin-top: 10px; font-size: 14px; color: var(--sub); line-height: 1.72; }

  .tab-bar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 50; height: calc(72px + env(safe-area-inset-bottom)); padding-bottom: env(safe-area-inset-bottom); display: flex; justify-content: space-around; align-items: center; background: rgba(255,255,255,0.97); backdrop-filter: blur(12px); border-top: 1.5px solid var(--line); }
  .tab-item { min-width: 72px; color: var(--muted); text-align: center; font-size: 12px; font-weight: 800; padding: 6px 8px; border-radius: 12px; }
  .tab-item i { display: block; font-style: normal; font-size: 20px; margin-bottom: 4px; }
  .tab-item.active { color: var(--primary-strong); }

  .modal { position: fixed; inset: 0; z-index: 1000; background: var(--bg); display: none; overflow-y: auto; padding: calc(24px + env(safe-area-inset-top)) 14px 24px; }
  .modal.show { display: block; }
  .modal-inner { width: min(100%, 700px); margin: 0 auto; }
  .modal-close { position: absolute; right: 22px; top: calc(18px + env(safe-area-inset-top)); width: 42px; height: 42px; border-radius: 50%; background: #fff; border: 1.5px solid var(--line); font-size: 20px; font-weight: 800; }
  .modal-title { font-size: 26px; line-height: 1.28; letter-spacing: -.03em; font-weight: 800; margin-top: 40px; }
  .modal-sub { margin-top: 10px; color: var(--sub); font-size: 15px; line-height: 1.72; }
  .modal-box { background: var(--card); border: 1.5px solid var(--line); border-radius: 18px; padding: 16px; margin-top: 16px; }
  .modal-box h3 { font-size: 16px; margin-bottom: 8px; font-weight: 800; color: var(--primary-strong); }
  .modal-box p { font-size: 15px; line-height: 1.75; white-space: pre-wrap; }
  .photo-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; }
  .photo-grid img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 12px; border: 1.5px solid var(--line); display: block; }
  .modal-actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 16px; }
  .result { margin-top: 14px; padding: 14px; border-radius: 14px; background: var(--primary-soft); color: var(--primary-strong); font-size: 15px; line-height: 1.72; font-weight: 700; }
  .honey { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden; }

  .footnote { padding: 28px 0 8px; color: var(--sub); font-size: 13px; line-height: 1.72; }

  @media (max-width: 430px) {
    .hero h1 { font-size: 26px; }
    .cta-card h2 { font-size: 20px; }
  }
</style>
```

- [ ] **Step 4: 인라인 색** — 학원 소개 문단 `style="margin-bottom:0; color:#dff8ec;"` → `style="margin-bottom:0; color:var(--text);"`
- [ ] **Step 5: 상담 안내 문구**(`#contact` 안 `<p>`) → `<p>학생 이름, 학교, 학년, 어머니 연락처만 남겨 주시면 원장님이 직접 전화드립니다.</p>`
- [ ] **Step 6: 미리보기 확인** — 다빈치스쿨 쪽 `.claude/launch.json`에 항목 추가(파일 없으면 `{"version":"0.0.1","configurations":[…]}`로 새로):

```json
{
  "name": "beomdavinci",
  "runtimeExecutable": "python",
  "runtimeArgs": ["-X", "utf8", "-m", "http.server", "5510", "--directory", "C:\\Users\\beaut\\OneDrive\\바탕 화면\\beomdavinci-site"],
  "port": 5510
}
```
`preview_start {name:"beomdavinci"}` → 스크린샷. Expected: 밝은 민트 바탕, 진한 글씨, 어두운 초록 바탕 없음, `getComputedStyle(document.body).fontFamily`에 Pretendard, 콘솔 에러 없음. (반 카드는 아직 옛 스크립트로 그려짐 — 색만 확인.)
- [ ] **Step 7: Commit**

```bash
git add css/theme.css index.html
git commit -m "style: 진한 민트 테마와 Pretendard 글꼴"
```

---

### Task 5: Edge Function `lesson-guide` + 공개 페이지 연결

**Files:** Create `supabase/functions/lesson-guide/index.ts`, `js/public.js`; Modify `index.html`(옛 `<script>…</script>` 통째로 → `<script type="module" src="/js/public.js"></script>`)

**Interfaces:**
- Consumes: RPC `list_public_classes`, `get_lesson_notes`; 표 `lesson_photos`, `classes(total_steps)`; 보관함 `lesson-photos`; `js/logic.js`
- Produces: Edge Function `POST /functions/v1/lesson-guide` body `{class_id: number, code: string, consent?: {student_name: string, agreed: true, version: string}}` → `{status:'ok', notes: {[step]: string}, photos: {[step]: string[]}}` | `{status:'wrong'|'locked'}` | `{status:'consent_required', version}` | 500 `{status:'error'}`. 동의 버전 상수 `CONSENT_VERSION = '2026-11-29'`(함수와 `public.js` 같은 값). 전역 `window.openInquiry()`, `window.closeModal()`

- [ ] **Step 1: `supabase/functions/lesson-guide/index.ts`**

```ts
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const CONSENT_VERSION = '2026-11-29';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ status: 'wrong' }, 405);
  let input: { class_id?: unknown; code?: unknown; consent?: { student_name?: unknown; agreed?: unknown; version?: unknown } };
  try { input = await req.json(); } catch { return json({ status: 'wrong' }, 400); }
  const classId = Number(input?.class_id);
  const code = String(input?.code ?? '');
  if (!Number.isInteger(classId) || !/^\d{4}$/.test(code)) return json({ status: 'wrong' });
  const studentName = String(input?.consent?.student_name ?? '').trim();
  const agreed = input?.consent?.agreed === true
    && input?.consent?.version === CONSENT_VERSION
    && studentName.length >= 1 && studentName.length <= 30;

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false }
  });
  const { data: result, error } = await sb.rpc('get_lesson_notes', { p_class_id: classId, p_code: code });
  if (error) { console.error(error); return json({ status: 'error' }, 500); }
  if (result?.status !== 'ok') return json({ status: result?.status ?? 'wrong' });

  if (!agreed) return json({ status: 'consent_required', version: CONSENT_VERSION });
  const { error: ec } = await sb.from('photo_consents').upsert(
    { class_id: classId, student_name: studentName, consent_version: CONSENT_VERSION },
    { onConflict: 'class_id,student_name,consent_version', ignoreDuplicates: true }
  );
  if (ec) { console.error(ec); return json({ status: 'error' }, 500); }

  const { data: cls, error: e1 } = await sb.from('classes').select('total_steps').eq('id', classId).single();
  if (e1) { console.error(e1); return json({ status: 'error' }, 500); }
  const { data: rows, error: e2 } = await sb.from('lesson_photos').select('step, path')
    .eq('class_id', classId).lte('step', cls.total_steps)
    .order('step').order('sort_order').order('id');
  if (e2) { console.error(e2); return json({ status: 'error' }, 500); }

  const photos: Record<string, string[]> = {};
  if (rows.length) {
    const { data: signed, error: e3 } = await sb.storage.from('lesson-photos').createSignedUrls(rows.map(r => r.path), 3600);
    if (e3) { console.error(e3); return json({ status: 'error' }, 500); }
    rows.forEach((r, i) => {
      const url = signed?.[i]?.signedUrl;
      if (url) (photos[String(r.step)] ??= []).push(url);
    });
  }
  return json({ status: 'ok', notes: result.notes, photos });
});
```

- [ ] **Step 2: [원장님 터미널] 배포** — `npx supabase@2.104.0 functions deploy lesson-guide --no-verify-jwt --use-api` → Expected: Deployed. (`--no-verify-jwt`: 학부모는 로그인하지 않음. 코드 확인은 함수 안에서 함.)
- [ ] **Step 3: 함수 확인**

Run:
```bash
node -e "import('./js/config.js').then(async c=>{const r=await fetch(c.SUPABASE_URL+'/functions/v1/lesson-guide',{method:'POST',headers:{'Content-Type':'application/json',apikey:c.SUPABASE_ANON_KEY},body:JSON.stringify({class_id:1,code:'0000'})});console.log(r.status,await r.text())})"
```
Expected: `200 {"status":"wrong"}`

- [ ] **Step 4: `js/public.js`**

```js
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { escapeHtml, seatsBadge, stepStateText, validateConsult } from './logic.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const ACCESS_KEY = 'beomeo_davinci_parent_access';
const PHONE_LINK = 'tel:+821086910594';
const KAKAO_LINK = 'http://pf.kakao.com/_xfxhhZX/chat';
const CONSENT_VERSION = '2026-11-29';
const CONSENT_TEXT = '수업 중 촬영한 사진과 수업 안내를 이 반 학부모에게만 공개하는 것에 동의합니다. 사진과 안내를 외부로 퍼뜨리지 않겠습니다.';

let classes = [];
let lastFocus = null;
let pending = null;

// 저장 꼴: { [classId]: { code, name, version } } — 옛 꼴(문자열)이나 버전이 다르면 없는 것으로 본다
function readAccess() {
  try { return JSON.parse(localStorage.getItem(ACCESS_KEY)) || {}; } catch { return {}; }
}
function savedAccess(classId) {
  const a = readAccess()[classId];
  return a && typeof a === 'object' && a.version === CONSENT_VERSION && /^\d{4}$/.test(a.code) && a.name ? a : null;
}
function writeAccess(map) {
  try { localStorage.setItem(ACCESS_KEY, JSON.stringify(map)); } catch { /* 저장이 막힌 브라우저 */ }
}

function renderDots(item) {
  let html = '';
  for (let i = 1; i <= item.total_steps; i++) {
    let cls = 'wait';
    if (i < item.current_step) cls = 'done';
    else if (i === item.current_step) cls = 'current';
    html += `<button class="dot ${cls}" type="button" aria-label="${i}차시 안내" data-class="${item.id}" data-step="${i}">${i}</button>`;
  }
  return html;
}

function renderCourses() {
  const list = document.getElementById('courseList');
  if (!classes.length) {
    list.innerHTML = '<div class="card"><p class="section-desc" style="margin:0">지금 공개된 반이 없습니다. 전화로 문의해 주세요.</p></div>';
    return;
  }
  list.innerHTML = classes.map(item => {
    const seat = seatsBadge(item.capacity, item.enrolled);
    const seatHtml = seat ? `<span class="badge ${seat.full ? 'b-full' : 'b-seat'}">${escapeHtml(seat.text)}</span>` : '';
    return `
      <article class="course-card">
        <div class="course-top">
          <span class="time-tag">${escapeHtml(item.day)} ${escapeHtml(item.time)}</span>
          <span class="course-badges"><span class="badge b-type">${escapeHtml(item.type)}</span>${seatHtml}</span>
        </div>
        <h3>${escapeHtml(item.title)}</h3>
        <p class="sub">${escapeHtml(item.subtitle)}</p>
        <ul>${(item.curriculum || []).map(t => `<li>${escapeHtml(t)}</li>`).join('')}</ul>
        <div class="dots-header">
          <span class="dots-title">차시별 안내</span>
          <span class="dots-state">${escapeHtml(stepStateText(item.current_step, item.total_steps))}</span>
        </div>
        <div class="dots-grid" role="group" aria-label="${escapeHtml(item.title)} 차시별 안내 버튼">${renderDots(item)}</div>
        <div class="step-chip">현재 진행: ${item.current_step > 0 ? `${item.current_step}차시` : '개강 전'}</div>
        <p class="guide-note">현재 진행 차시는 누구나 볼 수 있고, 차시별 안내와 수업 사진은 해당 반 학부모만 4자리 코드를 입력한 뒤 볼 수 있습니다.</p>
      </article>`;
  }).join('');
}

function renderLoadError() {
  document.getElementById('courseList').innerHTML = `
    <div class="card load-error">
      <p>반 정보를 불러오지 못했습니다. 전화로 문의해 주세요.</p>
      <a class="btn" href="${PHONE_LINK}">전화 문의</a>
    </div>`;
}

async function loadClasses() {
  const { data, error } = await sb.rpc('list_public_classes');
  if (error) { console.error(error); renderLoadError(); return; }
  classes = data || [];
  renderCourses();
}

async function fetchGuide(classId, code, name) {
  const { data, error } = await sb.functions.invoke('lesson-guide', {
    body: { class_id: classId, code, consent: { student_name: name, agreed: true, version: CONSENT_VERSION } }
  });
  if (error) throw error;
  return data; // {status, notes?, photos?}
}

async function requestGuide(classId, step) {
  const saved = savedAccess(classId);
  if (saved) {
    try {
      const res = await fetchGuide(classId, saved.code, saved.name);
      if (res.status === 'ok') { openDotInfo(classId, step, res); return; }
      if (res.status === 'wrong' || res.status === 'consent_required') {
        const access = readAccess();
        delete access[classId];
        writeAccess(access);
      }
    } catch (e) { console.error(e); }
  }
  pending = { classId, step };
  openParentCodePrompt(classId, step);
}

function openParentCodePrompt(classId, step) {
  const item = classes.find(c => c.id === classId);
  openModal(`
    <h2 id="modalTitle" class="modal-title">학부모 전용 차시 안내</h2>
    <p id="modalSub" class="modal-sub">${escapeHtml(item.title)} · ${step}차시 안내와 수업 사진은 해당 반 학부모만 볼 수 있습니다. 학원에서 받은 4자리 숫자 코드와 학생 이름을 입력하고 아래 내용에 동의해 주세요. 이 휴대폰에서는 처음 한 번만 입력합니다.</p>
    <div class="field">
      <label for="parentCodeInput">4자리 열람 코드</label>
      <input id="parentCodeInput" inputmode="numeric" maxlength="4" placeholder="숫자 4자리" autocomplete="off" />
    </div>
    <div class="field">
      <label for="studentNameInput">학생 이름</label>
      <input id="studentNameInput" maxlength="30" placeholder="홍길동" autocomplete="off" />
    </div>
    <div class="modal-box">
      <h3>사진·안내 공개 동의 (필수)</h3>
      <p>${escapeHtml(CONSENT_TEXT)}</p>
      <label style="display:flex;gap:10px;align-items:flex-start;margin-top:10px;font-weight:800;font-size:15px">
        <input type="checkbox" id="consentCheck" style="width:22px;height:22px;accent-color:var(--primary);flex:0 0 auto;margin-top:2px" />
        <span>위 내용에 동의합니다.</span>
      </label>
      <p class="hint">동의를 철회하시려면 학원으로 연락해 주세요.</p>
    </div>
    <div id="parentCodeError" class="error" hidden></div>
    <div class="modal-actions">
      <button class="btn" type="button" id="parentCodeSubmit">확인</button>
      <button class="btn-ghost" type="button" data-close>닫기</button>
    </div>`, '#parentCodeInput');
  const input = document.getElementById('parentCodeInput');
  input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 4); });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') submitParentCode(); });
  document.getElementById('parentCodeSubmit').addEventListener('click', submitParentCode);
}

async function submitParentCode() {
  if (!pending) return;
  const input = document.getElementById('parentCodeInput');
  const error = document.getElementById('parentCodeError');
  const button = document.getElementById('parentCodeSubmit');
  const code = (input.value || '').replace(/\D/g, '');
  const name = (document.getElementById('studentNameInput').value || '').trim();
  const agreed = document.getElementById('consentCheck').checked;
  const show = msg => { error.hidden = false; error.textContent = msg; };
  if (!/^\d{4}$/.test(code)) { show('숫자 4자리를 정확히 입력해 주세요.'); return; }
  if (!name || name.length > 30) { show('학생 이름을 입력해 주세요.'); return; }
  if (!agreed) { show('사진·안내 공개에 동의해 주셔야 볼 수 있습니다.'); return; }
  button.disabled = true;
  try {
    const res = await fetchGuide(pending.classId, code, name);
    if (res.status === 'locked') { show('틀린 입력이 많아 잠시 잠겼습니다. 1시간 뒤에 다시 시도하시거나 학원으로 문의해 주세요.'); return; }
    if (res.status === 'consent_required') { show('동의 문구가 바뀌었습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.'); return; }
    if (res.status !== 'ok') { show('열람 코드가 올바르지 않습니다.'); return; }
    const access = readAccess();
    access[pending.classId] = { code, name, version: CONSENT_VERSION };
    writeAccess(access);
    const target = pending;
    pending = null;
    openDotInfo(target.classId, target.step, res);
  } catch (e) {
    console.error(e);
    show('잠시 후 다시 시도해 주세요.');
  } finally {
    if (document.getElementById('parentCodeSubmit')) button.disabled = false;
  }
}

function openDotInfo(classId, step, guide) {
  const item = classes.find(c => c.id === classId);
  const cur = item.current_step;
  const stateText = cur === 0 ? '아직 개강 전입니다.'
    : cur === step ? '현재 이 차시를 진행 중입니다.'
    : cur > step ? '이미 진행을 마친 차시입니다.'
    : '아직 진행 전 차시입니다.';
  const note = String(guide.notes?.[String(step)] ?? '').trim();
  const lessonText = note
    || (cur >= step && cur > 0 ? '아직 이 차시 수업 안내가 등록되지 않았습니다.' : '아직 진행 전 차시라 수업 안내가 등록되지 않았습니다.');
  const photos = guide.photos?.[String(step)] || [];
  const photoHtml = photos.length ? `
    <div class="modal-box"><h3>수업 사진 ${photos.length}장</h3>
      <div class="photo-grid">${photos.map((u, i) => `<a href="${escapeHtml(u)}" target="_blank" rel="noopener"><img src="${escapeHtml(u)}" alt="${step}차시 수업 사진 ${i + 1}" loading="lazy" /></a>`).join('')}</div>
      <p class="hint">사진을 누르면 크게 볼 수 있습니다. 사진 주소는 1시간 뒤 만료됩니다.</p>
    </div>` : '';
  openModal(`
    <h2 id="modalTitle" class="modal-title">${escapeHtml(item.title)}</h2>
    <p id="modalSub" class="modal-sub">${step}차시 안내</p>
    <div class="modal-box"><h3>${step}차시 진행 상태</h3><p>${stateText}</p></div>
    <div class="modal-box"><h3>수업 안내</h3><p>${escapeHtml(lessonText)}</p></div>
    ${photoHtml}
    <div class="modal-actions">
      <button class="btn" type="button" data-inquiry>상담 신청</button>
      <button class="btn-ghost" type="button" data-close>닫기</button>
    </div>`, '.btn');
}

function openInquiry() {
  openModal(`
    <h2 id="modalTitle" class="modal-title">상담 신청</h2>
    <p id="modalSub" class="modal-sub">아래 네 가지만 남겨 주시면 원장님이 직접 전화드립니다.</p>
    <form id="inquiryForm" novalidate>
      <div class="field"><label for="student_name">학생 이름</label><input id="student_name" name="student_name" maxlength="30" placeholder="홍길동" autocomplete="off" /><div class="error" data-err="student_name" hidden></div></div>
      <div class="field"><label for="school">학교</label><input id="school" name="school" maxlength="40" placeholder="범어초등학교" autocomplete="off" /><div class="error" data-err="school" hidden></div></div>
      <div class="field"><label for="grade">학년</label><input id="grade" name="grade" maxlength="20" placeholder="5학년" autocomplete="off" /><div class="error" data-err="grade" hidden></div></div>
      <div class="field"><label for="mother_phone">어머니 연락처</label><input id="mother_phone" name="mother_phone" type="tel" inputmode="tel" maxlength="13" placeholder="010-0000-0000" autocomplete="tel" /><div class="error" data-err="mother_phone" hidden></div></div>
      <div class="honey" aria-hidden="true"><label for="website">website</label><input id="website" name="website" tabindex="-1" autocomplete="off" /></div>
      <div class="modal-actions">
        <button class="btn" type="submit" id="inquirySubmit">신청하기</button>
        <a class="btn-ghost" href="${PHONE_LINK}">바로 전화하기</a>
      </div>
      <div id="result" class="result" hidden></div>
    </form>
    <div class="modal-actions"><a class="btn-dark" href="${KAKAO_LINK}" target="_blank" rel="noopener">카카오톡 채널로 문의</a></div>`, '#student_name');
  const form = document.getElementById('inquiryForm');
  form.addEventListener('submit', submitInquiry);
  form.addEventListener('input', e => {
    const err = form.querySelector(`[data-err="${e.target.name}"]`);
    if (err) err.hidden = true;
  });
}

async function submitInquiry(e) {
  e.preventDefault();
  const form = e.target;
  const result = document.getElementById('result');
  const button = document.getElementById('inquirySubmit');
  if (form.website.value) { result.hidden = false; result.textContent = '신청이 접수됐습니다.'; return; }
  const { value, errors } = validateConsult({
    student_name: form.student_name.value, school: form.school.value,
    grade: form.grade.value, mother_phone: form.mother_phone.value
  });
  form.querySelectorAll('[data-err]').forEach(el => {
    const msg = errors[el.dataset.err];
    el.hidden = !msg;
    el.textContent = msg || '';
  });
  if (Object.keys(errors).length) return;
  button.disabled = true;
  const { error } = await sb.from('consult_requests').insert(value);
  button.disabled = false;
  result.hidden = false;
  if (error) {
    console.error(error);
    result.textContent = '접수하지 못했습니다. 잠시 후 다시 시도하시거나 전화로 문의해 주세요.';
    return;
  }
  result.innerHTML = `신청이 접수됐습니다.<br>${escapeHtml(value.student_name)} 학생 상담을 위해 곧 전화드리겠습니다.`;
  form.reset();
}

function openModal(html, focusSelector) {
  lastFocus = document.activeElement;
  const modal = document.getElementById('modal');
  document.getElementById('modalInner').innerHTML = html;
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  setTimeout(() => {
    const t = focusSelector && document.querySelector(`#modalInner ${focusSelector}`);
    if (t) t.focus();
  }, 20);
}

function closeModal() {
  const modal = document.getElementById('modal');
  modal.classList.remove('show');
  modal.setAttribute('aria-hidden', 'true');
  document.getElementById('modalInner').innerHTML = '';
  document.body.style.overflow = '';
  pending = null;
  if (lastFocus && typeof lastFocus.focus === 'function') setTimeout(() => lastFocus.focus(), 10);
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.getElementById('modal').classList.contains('show')) closeModal();
});
document.addEventListener('click', e => {
  const dot = e.target.closest('.dot[data-class]');
  if (dot) { requestGuide(Number(dot.dataset.class), Number(dot.dataset.step)); return; }
  if (e.target.closest('[data-close]')) { closeModal(); return; }
  if (e.target.closest('[data-inquiry]')) { openInquiry(); }
});

window.openInquiry = openInquiry;
window.closeModal = closeModal;

loadClasses();
```

- [ ] **Step 5: 옛 스크립트 교체 확인** — `grep -nE "defaultClasses|feedbackMap|DEFAULT_PARENT|1201|localStorage|<script" index.html` → `<script type="module" src="/js/public.js"></script>` 한 줄만. `grep -rn "1201" index.html js/` → 없음.
- [ ] **Step 6: 테스트** — `node --test tests/` → PASS
- [ ] **Step 7: 미리보기 확인**
  - 반 카드 5개(DB 순서), 차시 버튼 9개, 정원 비어 배지 없음, 진한 글씨.
  - 1번 반 3차시 → 코드 창(코드·학생 이름·동의 체크) → 체크 없이 확인 → "동의해 주셔야" 문구 → `0000`+이름+체크 → "열람 코드가 올바르지 않습니다." → `1201`+이름 `연결 테스트`+체크 → 안내 창(사진 없음). 창을 닫고 2차시 → 다시 묻지 않고 바로 열림.
  - 함수에 동의 없이 맞는 코드 → `consent_required`: Step 3 명령에서 `code:'1201'`로 바꿔 실행 → `{"status":"consent_required",...}`.
  - 상담 신청: 빈 칸 제출 → 네 칸 빨간 안내. 정상 입력(학생 이름 `연결 테스트`) → 접수 문구(이 건은 Task 7에서 삭제).
  - 콘솔 에러 없음.
- [ ] **Step 8: Commit**

```bash
git add supabase/functions index.html js/public.js
git commit -m "feat: 학부모 안내·사진 함수(lesson-guide)와 공개 페이지 Supabase 연결"
```

---

### Task 6: 관리자 — 공용 모듈, 로그인, 탭, 반 관리

**Files:** Create `admin.html`, `js/admin-common.js`, `js/admin.js`, 임시 `js/admin-library.js`, 임시 `js/admin-compose.js`

**Interfaces:**
- Produces `js/admin-common.js`: `export const sb` (supabase client, 세션 유지), `export function toast(msg: string)`, `export function fail(error, msg?: string)`, `export const state = { classes: [], courses: [], consents: [], tab: 'classes' }`
- Produces `js/admin-library.js`: `export async function renderLibraryTab(panel: HTMLElement)`
- Produces `js/admin-compose.js`: `export async function renderComposeTab(panel: HTMLElement)`
- `js/admin.js`: `renderShell()`는 `state.tab`에 따라 `renderClassesTab | renderComposeTab | renderLibraryTab | renderConsultTab`을 `panel`과 함께 부른다. 각 탭 모듈은 자기 이벤트를 `panel` 안에서만 처리한다(패널은 탭을 바꿀 때마다 새로 만듦 → 이벤트 중복 없음).

- [ ] **Step 1: `admin.html`**

```html
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <meta name="theme-color" content="#E6F5EE" />
  <title>관리자 | 범어다빈치스쿨</title>
  <link rel="stylesheet" href="/css/theme.css" />
  <style>
    body { padding: 0 0 48px; }
    .top { background: var(--primary-faint); border-bottom: 1.5px solid var(--line); padding: 14px 0; position: sticky; top: 0; z-index: 10; }
    .top-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    .top h1 { font-size: 19px; font-weight: 800; }
    .top-actions { display: flex; gap: 8px; }
    .tabs { display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
    .tab { padding: 10px 16px; border-radius: 999px; background: #fff; border: 1.5px solid var(--line); font-weight: 800; color: var(--sub); }
    .tab.active { background: var(--primary-strong); border-color: var(--primary-strong); color: #fff; }
    .tab .count { margin-left: 6px; background: var(--seat-bg); color: var(--seat-text); border-radius: 999px; padding: 1px 7px; font-size: 12px; }
    .toolbar { display: flex; justify-content: space-between; align-items: center; margin: 18px 0 12px; gap: 10px; flex-wrap: wrap; }
    .toolbar h2 { font-size: 18px; font-weight: 800; }
    .list { display: grid; gap: 14px; }
    .class-card h3 { font-size: 18px; font-weight: 800; }
    .meta { font-size: 14px; color: var(--sub); margin-top: 2px; font-weight: 600; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10px; }
    .grid3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 10px; }
    .box { margin-top: 16px; padding: 14px; border-radius: 14px; background: var(--primary-faint); border: 1.5px solid var(--line); }
    .box h4 { font-size: 15px; font-weight: 800; margin-bottom: 8px; color: var(--primary-strong); }
    .steps { display: flex; gap: 6px; flex-wrap: wrap; }
    .step-btn { min-width: 42px; height: 42px; padding: 0 10px; border-radius: 999px; background: #fff; border: 1.5px solid var(--line); font-weight: 800; }
    .step-btn.active { background: var(--primary); color: #fff; border-color: var(--primary); }
    .total-row { display: flex; align-items: center; gap: 10px; margin-top: 12px; }
    .round { width: 42px; height: 42px; border-radius: 50%; background: #fff; border: 1.5px solid var(--line); font-size: 20px; font-weight: 800; }
    .total-row strong { min-width: 100px; text-align: center; font-weight: 800; }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
    .check { display: flex; align-items: center; gap: 8px; margin-top: 14px; font-size: 15px; font-weight: 800; }
    .check input { width: 22px; height: 22px; accent-color: var(--primary); flex: 0 0 auto; }
    .empty { color: var(--sub); text-align: center; padding: 30px 0; font-weight: 600; }
    .toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); background: var(--text); color: #fff; padding: 12px 18px; border-radius: 12px; font-weight: 800; z-index: 100; max-width: calc(100% - 32px); }
    .login { max-width: 420px; margin: 60px auto 0; }
    .login h1 { font-size: 24px; font-weight: 800; margin-bottom: 4px; }
    .consult { display: grid; grid-template-columns: auto 1fr; gap: 12px; align-items: start; }
    .consult.done { opacity: .6; }
    .consult .name { font-weight: 800; font-size: 17px; }
    .consult .line { font-size: 15px; color: var(--sub); }
    .consult a { color: var(--primary-strong); font-weight: 800; }
    .opt { display: flex; gap: 10px; align-items: flex-start; background: #fff; border: 1.5px solid var(--line); border-radius: 12px; padding: 10px 12px; margin-top: 8px; font-size: 15px; line-height: 1.6; cursor: pointer; }
    .opt input { width: 20px; height: 20px; margin-top: 3px; accent-color: var(--primary); flex: 0 0 auto; }
    .preview { white-space: pre-wrap; background: #fff; border: 1.5px solid var(--line); border-radius: 12px; padding: 14px; font-size: 15px; line-height: 1.7; min-height: 160px; }
    .thumbs { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 8px; margin-top: 10px; }
    .thumb { position: relative; }
    .thumb img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 10px; border: 1.5px solid var(--line); display: block; }
    .thumb button { position: absolute; right: 6px; top: 6px; background: var(--danger); color: #fff; border-radius: 999px; padding: 4px 10px; font-size: 13px; font-weight: 800; }
    details.step-box { margin-top: 10px; background: #fff; border: 1.5px solid var(--line); border-radius: 12px; padding: 10px 12px; }
    details.step-box summary { font-weight: 800; cursor: pointer; font-size: 16px; }
    .snip { border-top: 1px dashed var(--line); padding-top: 10px; margin-top: 10px; }
    .kind-title { font-weight: 800; margin-top: 12px; color: var(--primary-strong); }
    @media (max-width: 560px) { .grid2, .grid3 { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <div id="app"></div>
  <div id="toast" class="toast" hidden></div>
  <script type="module" src="/js/admin.js"></script>
</body>
</html>
```

- [ ] **Step 2: `js/admin-common.js`**

```js
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
export const state = { classes: [], courses: [], consents: [], tab: 'classes' };

export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, 2600);
}

export function fail(error, msg = '저장하지 못했어요. 다시 시도해 주세요.') {
  console.error(error);
  toast(msg);
}
```

- [ ] **Step 3: 임시 탭 모듈** (Task 8·9에서 교체)

`js/admin-library.js`:
```js
export async function renderLibraryTab(panel) {
  panel.innerHTML = '<p class="empty">공지 저장소는 다음 단계에서 열립니다.</p>';
}
```
`js/admin-compose.js`:
```js
export async function renderComposeTab(panel) {
  panel.innerHTML = '<p class="empty">공지 만들기는 다음 단계에서 열립니다.</p>';
}
```

- [ ] **Step 4: `js/admin.js`** (로그인·탭·반 관리. 상담 탭은 Task 7에서 채움)

```js
import { sb, state, toast, fail } from './admin-common.js';
import { escapeHtml, resizeTotal, randomParentCode, MAX_STEPS } from './logic.js';
import { renderLibraryTab } from './admin-library.js';
import { renderComposeTab } from './admin-compose.js';

const app = document.getElementById('app');
let newConsultCount = 0;
const TABS = [['classes', '반 관리'], ['compose', '공지 만들기'], ['library', '공지 저장소'], ['consults', '상담 신청']];

// ---------- 로그인 ----------
function renderLogin(message = '') {
  app.innerHTML = `
    <div class="wrap login">
      <h1>관리자 로그인</h1>
      <p class="hint">범어다빈치스쿨 원장님 전용 화면입니다.</p>
      <form id="loginForm">
        <div class="field"><label for="email">이메일</label><input id="email" type="email" autocomplete="username" required /></div>
        <div class="field"><label for="password">비밀번호</label><input id="password" type="password" autocomplete="current-password" required /></div>
        <div class="error" id="loginError" ${message ? '' : 'hidden'}>${escapeHtml(message)}</div>
        <div class="actions"><button class="btn" type="submit" id="loginBtn">로그인</button></div>
      </form>
    </div>`;
  document.getElementById('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = document.getElementById('loginBtn');
    btn.disabled = true;
    const { error } = await sb.auth.signInWithPassword({
      email: document.getElementById('email').value.trim(),
      password: document.getElementById('password').value
    });
    btn.disabled = false;
    if (error) {
      const el = document.getElementById('loginError');
      el.hidden = false;
      el.textContent = '이메일 또는 비밀번호가 맞지 않아요.';
      return;
    }
    boot();
  });
}

async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { renderLogin(); return; }
  const { data: ok, error } = await sb.rpc('is_admin');
  if (error || !ok) {
    await sb.auth.signOut();
    renderLogin('관리자로 등록된 계정이 아니에요.');
    return;
  }
  await refreshConsultCount();
  renderShell();
}

export async function refreshConsultCount() {
  const { count } = await sb.from('consult_requests').select('id', { count: 'exact', head: true }).eq('contacted', false);
  newConsultCount = count || 0;
}

// ---------- 틀 ----------
export function renderShell() {
  app.innerHTML = `
    <header class="top">
      <div class="wrap">
        <div class="top-row">
          <h1>범어다빈치스쿨 관리자</h1>
          <div class="top-actions">
            <a class="btn-ghost" href="/" target="_blank" rel="noopener">홈페이지 보기</a>
            <button class="btn-ghost" type="button" id="logoutBtn">로그아웃</button>
          </div>
        </div>
        <nav class="tabs">${TABS.map(([key, label]) => `
          <button class="tab ${state.tab === key ? 'active' : ''}" type="button" data-tab="${key}">${label}${key === 'consults' && newConsultCount ? `<span class="count">${newConsultCount}</span>` : ''}</button>`).join('')}
        </nav>
      </div>
    </header>
    <main class="wrap" id="panel"></main>`;
  document.getElementById('logoutBtn').addEventListener('click', async () => { await sb.auth.signOut(); renderLogin(); });
  app.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { state.tab = b.dataset.tab; renderShell(); }));
  const panel = document.getElementById('panel');
  const render = { classes: renderClassesTab, compose: renderComposeTab, library: renderLibraryTab, consults: renderConsultTab }[state.tab];
  render(panel);
}

// ---------- 반 관리 ----------
async function renderClassesTab(panel) {
  panel.innerHTML = '<p class="empty">불러오는 중…</p>';
  const [cls, crs, con] = await Promise.all([
    sb.from('classes').select('*').order('sort_order').order('id'),
    sb.from('courses').select('*').order('name'),
    sb.from('photo_consents').select('*').order('created_at')
  ]);
  if (cls.error || crs.error || con.error) {
    fail(cls.error || crs.error || con.error, '반 목록을 불러오지 못했어요.');
    panel.innerHTML = '<p class="empty">반 목록을 불러오지 못했어요. 새로고침해 주세요.</p>';
    return;
  }
  state.classes = cls.data;
  state.courses = crs.data;
  state.consents = con.data;
  panel.innerHTML = `
    <div class="toolbar"><h2>반 ${state.classes.length}개</h2><button class="btn" type="button" data-act="add">새 반 추가</button></div>
    <div class="list">${state.classes.map(classCardHtml).join('') || '<p class="empty">아직 반이 없어요. 새 반을 추가해 주세요.</p>'}</div>`;
  panel.addEventListener('click', onClassClick);
  panel.addEventListener('submit', onClassSubmit);
}

function field(id, key, label, value, attrs = '') {
  return `<div class="field"><label for="${key}-${id}">${label}</label><input id="${key}-${id}" name="${key}" value="${escapeHtml(value ?? '')}" ${attrs} /></div>`;
}

function classCardHtml(c) {
  const note = c.current_step > 0 ? (c.lesson_notes?.[String(c.current_step)] ?? '') : '';
  let steps = `<button class="step-btn ${c.current_step === 0 ? 'active' : ''}" type="button" data-act="step" data-step="0">개강 전</button>`;
  for (let i = 1; i <= c.total_steps; i++) {
    steps += `<button class="step-btn ${c.current_step === i ? 'active' : ''}" type="button" data-act="step" data-step="${i}">${i}</button>`;
  }
  const courseOptions = `<option value="">(과정 없음)</option>` + state.courses.map(co =>
    `<option value="${co.id}" ${co.id === c.course_id ? 'selected' : ''}>${escapeHtml(co.name)}</option>`).join('');
  return `
  <article class="card class-card" data-id="${c.id}">
    <h3>${escapeHtml(c.title || '제목 없음')}</h3>
    <p class="meta">${escapeHtml(c.day)} ${escapeHtml(c.time)} · ${c.is_visible ? '홈페이지에 보임' : '숨김'}</p>

    <div class="box">
      <h4>진도</h4>
      <div class="steps">${steps}</div>
      <div class="total-row">
        <button class="round" type="button" data-act="total" data-delta="-1" aria-label="전체 차시 하나 줄이기">−</button>
        <strong>전체 ${c.total_steps}차시</strong>
        <button class="round" type="button" data-act="total" data-delta="1" aria-label="전체 차시 하나 늘리기">+</button>
      </div>
      <div class="field">
        <label for="note-${c.id}">${c.current_step > 0 ? `${c.current_step}차시 안내 직접 고치기 (보통은 [공지 만들기]에서 자동 저장)` : '개강 전에는 차시 안내가 없어요'}</label>
        <textarea id="note-${c.id}" ${c.current_step > 0 ? '' : 'disabled'}>${escapeHtml(note)}</textarea>
      </div>
      <div class="actions">
        <button class="btn" type="button" data-act="note" ${c.current_step > 0 ? '' : 'disabled'}>안내 저장</button>
        <button class="btn-ghost" type="button" data-act="unlock">코드 잠금 풀기</button>
      </div>
    </div>

    ${consentBoxHtml(c)}

    <form class="box" data-form>
      <h4>반 정보</h4>
      <div class="grid3">
        ${field(c.id, 'day', '요일', c.day)}
        ${field(c.id, 'time', '시간', c.time)}
        ${field(c.id, 'type', '구분', c.type)}
      </div>
      ${field(c.id, 'title', '책·반 제목', c.title)}
      ${field(c.id, 'subtitle', '반 소개 한 줄', c.subtitle)}
      <div class="field"><label for="curriculum-${c.id}">커리큘럼 (한 줄에 하나)</label><textarea id="curriculum-${c.id}" name="curriculum">${escapeHtml((c.curriculum || []).join('\n'))}</textarea></div>
      <div class="grid2">
        <div class="field"><label for="course-${c.id}">공지 저장소 과정</label><select id="course-${c.id}" name="course_id">${courseOptions}</select></div>
        ${field(c.id, 'fee_every', '수업료 안내 주기 (몇 차시마다, 비우면 없음)', c.fee_every ?? '', 'inputmode="numeric"')}
      </div>
      <div class="grid3">
        ${field(c.id, 'capacity', '정원 (비우면 표시 안 함)', c.capacity ?? '', 'inputmode="numeric"')}
        ${field(c.id, 'enrolled', '현재 인원', c.enrolled, 'inputmode="numeric"')}
        ${field(c.id, 'parent_code', '학부모 코드 (숫자 4자리)', c.parent_code, 'inputmode="numeric" maxlength="4"')}
      </div>
      <div class="grid2">
        ${field(c.id, 'sort_order', '보이는 순서 (작을수록 위)', c.sort_order, 'inputmode="numeric"')}
        <label class="check"><input type="checkbox" name="is_visible" ${c.is_visible ? 'checked' : ''} /> 홈페이지에 보이기</label>
      </div>
      <div class="error" data-form-error hidden></div>
      <div class="actions">
        <button class="btn" type="submit">반 정보 저장</button>
        <button class="btn-danger" type="button" data-act="delete">이 반 삭제</button>
      </div>
    </form>
  </article>`;
}

function consentBoxHtml(c) {
  const list = (state.consents || []).filter(x => x.class_id === c.id);
  return `
    <div class="box">
      <h4>사진·안내 공개 동의 ${list.length}명</h4>
      <p class="hint">학부모가 처음 코드를 넣을 때 학생 이름과 함께 동의한 기록이에요. 명단에 없는 학생은 얼굴이 나오지 않게 찍어 주세요.</p>
      ${list.map(x => `
        <div class="actions" style="align-items:center;justify-content:space-between" data-consent="${x.id}">
          <span><strong>${escapeHtml(x.student_name)}</strong> · ${new Date(x.created_at).toLocaleDateString('ko-KR')}</span>
          <button class="btn-danger" type="button" data-act="consent-del">기록 지우기</button>
        </div>`).join('') || '<p class="hint">아직 동의한 학부모가 없어요.</p>'}
    </div>`;
}

function replaceCard(updated) {
  state.classes = state.classes.map(c => (c.id === updated.id ? updated : c));
  const el = document.querySelector(`.class-card[data-id="${updated.id}"]`);
  if (el) el.outerHTML = classCardHtml(updated);
}

async function updateClass(id, patch, okMsg = '저장했어요') {
  const { data, error } = await sb.from('classes').update(patch).eq('id', id).select().single();
  if (error) { fail(error); return null; }
  replaceCard(data);
  toast(okMsg);
  return data;
}

function readForm(form, id) {
  const v = name => form.elements[name].value.trim();
  const optionalInt = (name, min, max) => {
    const s = v(name);
    if (s === '') return { ok: true, value: null };
    const n = Number(s);
    return /^\d+$/.test(s) && n >= min && n <= max ? { ok: true, value: n } : { ok: false };
  };
  const capacity = optionalInt('capacity', 0, 999);
  const fee = optionalInt('fee_every', 1, MAX_STEPS);
  const enrolledStr = v('enrolled');
  const sortStr = v('sort_order');
  const code = v('parent_code');
  if (!capacity.ok) return { error: '정원은 숫자로 쓰거나 비워 주세요.' };
  if (!fee.ok) return { error: `수업료 안내 주기는 1~${MAX_STEPS} 사이 숫자로 쓰거나 비워 주세요.` };
  if (!/^\d+$/.test(enrolledStr)) return { error: '현재 인원은 숫자로 써 주세요.' };
  if (!/^-?\d+$/.test(sortStr)) return { error: '보이는 순서는 숫자로 써 주세요.' };
  if (!/^\d{4}$/.test(code)) return { error: '학부모 코드는 숫자 4자리여야 해요.' };
  if (state.classes.some(c => c.parent_code === code && c.id !== id)) {
    return { error: '다른 반과 같은 학부모 코드예요. 다른 숫자로 바꿔 주세요.' };
  }
  const courseVal = form.elements.course_id.value;
  return {
    patch: {
      day: v('day'), time: v('time'), type: v('type'), title: v('title'), subtitle: v('subtitle'),
      curriculum: form.elements.curriculum.value.split('\n').map(s => s.trim()).filter(Boolean),
      course_id: courseVal === '' ? null : Number(courseVal),
      fee_every: fee.value, capacity: capacity.value, enrolled: Number(enrolledStr),
      parent_code: code, sort_order: Number(sortStr), is_visible: form.elements.is_visible.checked
    }
  };
}

async function addClass() {
  const used = new Set(state.classes.map(c => c.parent_code));
  const minOrder = state.classes.length ? Math.min(...state.classes.map(c => c.sort_order)) : 1;
  const { error } = await sb.from('classes').insert({
    day: '요일', time: '시간', type: '탐구반', title: '새 반 제목', subtitle: '반 소개를 입력해 주세요.',
    curriculum: [], total_steps: 9, current_step: 0, capacity: null, enrolled: 0, fee_every: 4,
    is_visible: false, sort_order: minOrder - 1, parent_code: randomParentCode(used)
  });
  if (error) { fail(error, '반을 추가하지 못했어요.'); return; }
  toast('새 반을 맨 위에 숨김 상태로 추가했어요. 내용을 채우고 "홈페이지에 보이기"를 켜 주세요.');
  renderShell();
}

async function deleteClass(c) {
  if (!confirm(`"${c.title}" 반을 삭제할까요? 차시 안내·보낸 공지·수업 사진도 함께 지워지고 되돌릴 수 없어요.\n잠시 내리기만 하려면 "홈페이지에 보이기"를 끄세요.`)) return;
  const { data: photos, error: e1 } = await sb.from('lesson_photos').select('path').eq('class_id', c.id);
  if (e1) { fail(e1, '삭제하지 못했어요.'); return; }
  if (photos.length) {
    const { error: e2 } = await sb.storage.from('lesson-photos').remove(photos.map(p => p.path));
    if (e2) { fail(e2, '사진을 지우지 못해 삭제를 멈췄어요.'); return; }
  }
  const { error } = await sb.from('classes').delete().eq('id', c.id);
  if (error) { fail(error, '삭제하지 못했어요.'); return; }
  toast('삭제했어요');
  renderShell();
}

async function onClassClick(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'add') { addClass(); return; }
  const card = btn.closest('.class-card');
  if (!card) return;
  const c = state.classes.find(x => String(x.id) === card.dataset.id);
  if (!c) return;
  if (act === 'step') {
    await updateClass(c.id, { current_step: Number(btn.dataset.step) }, '진도를 바꿨어요');
  } else if (act === 'total') {
    const next = resizeTotal(c.current_step, c.total_steps, Number(btn.dataset.delta));
    if (next.total === c.total_steps) { toast(`전체 차시는 1~${MAX_STEPS} 사이예요`); return; }
    await updateClass(c.id, { total_steps: next.total, current_step: next.current }, `전체 ${next.total}차시로 바꿨어요`);
  } else if (act === 'note') {
    const text = document.getElementById(`note-${c.id}`).value;
    await updateClass(c.id, { lesson_notes: { ...(c.lesson_notes || {}), [String(c.current_step)]: text } }, '차시 안내를 저장했어요');
  } else if (act === 'unlock') {
    const { error } = await sb.rpc('reset_code_attempts', { p_class_id: c.id });
    if (error) { fail(error, '잠금을 풀지 못했어요.'); return; }
    toast('이 반 코드 잠금을 풀었어요');
  } else if (act === 'consent-del') {
    if (!confirm('이 동의 기록을 지울까요? (동의 철회 요청을 받았을 때 사용)\n그 학부모 휴대폰에서는 다음에 다시 동의를 물어요.')) return;
    const id = Number(btn.closest('[data-consent]').dataset.consent);
    const { error } = await sb.from('photo_consents').delete().eq('id', id);
    if (error) { fail(error, '지우지 못했어요.'); return; }
    state.consents = state.consents.filter(x => x.id !== id);
    replaceCard(c);
    toast('동의 기록을 지웠어요');
  } else if (act === 'delete') {
    deleteClass(c);
  }
}

async function onClassSubmit(e) {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  const id = Number(form.closest('.class-card').dataset.id);
  const { patch, error } = readForm(form, id);
  const errEl = form.querySelector('[data-form-error]');
  if (error) { errEl.hidden = false; errEl.textContent = error; return; }
  errEl.hidden = true;
  await updateClass(id, patch, '반 정보를 저장했어요');
}

// ---------- 상담 신청 (Task 7에서 채움) ----------
async function renderConsultTab(panel) {
  panel.innerHTML = '<p class="empty">상담 신청 탭은 다음 단계에서 열립니다.</p>';
}

sb.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') renderLogin(); });
boot();
```

- [ ] **Step 5: 테스트** — `node --test tests/` → PASS
- [ ] **Step 6: 미리보기 확인** (`http://localhost:5510/admin.html` — 로컬 서버는 cleanUrls 없음)
  - 로그인 전: 로그인 화면만. 틀린 비밀번호 → 오류 문구.
  - **[원장님]** 직접 로그인(Claude는 비밀번호를 입력하지 않음).
  - 탭 4개. 반 5개, 과정 선택에 같은 이름 과정이 골라져 있음, 수업료 주기 4.
  - 1번 반 진도 4 → 공개 페이지 새로고침 4/9차시.
  - 전체 차시 −로 9→3 → 현재 3. +로 9 → 4 눌러 예전 4차시 안내 그대로.
  - 정원 8·인원 6 → 공개 "2자리 남음", 인원 8 → "마감", 정원 비움 → 배지 없음.
  - 같은 학부모 코드 → 오류, 저장 안 됨.
  - 새 반 추가(숨김) → 공개 페이지에 없음 → 삭제.
  - 1번 반 카드 "사진·안내 공개 동의 1명 · 연결 테스트"(Task 5에서 넣은 것) → [기록 지우기] → 0명.
  - **잠금 확인**: 새 반 하나 추가 → "홈페이지에 보이기" 켜고 저장 → 그 반 id로 아래를 21번 실행되게 돌림 → 마지막 응답 `locked` → [코드 잠금 풀기] → 맞는 코드로 `ok` → 그 반 삭제.

```bash
node -e "import('./js/config.js').then(async c=>{const id=Number(process.argv[1]);let last;for(let i=0;i<21;i++){const r=await fetch(c.SUPABASE_URL+'/rest/v1/rpc/get_lesson_notes',{method:'POST',headers:{'Content-Type':'application/json',apikey:c.SUPABASE_ANON_KEY,Authorization:'Bearer '+c.SUPABASE_ANON_KEY},body:JSON.stringify({p_class_id:id,p_code:'9999'})});last=await r.json()}console.log(last)})" <반 id>
```
(새 반 코드가 우연히 9999면 다른 숫자로.) Expected: `{ status: 'locked' }`
  - 콘솔 에러 없음.
- [ ] **Step 7: Commit**

```bash
git add admin.html js/admin.js js/admin-common.js js/admin-library.js js/admin-compose.js
git commit -m "feat(admin): 관리자 로그인·탭·반 관리(진도·전체 차시·정원·코드·과정·수업료 주기·잠금 풀기)"
```

---

### Task 7: 관리자 — 상담 신청 탭

**Files:** Modify `js/admin.js` — Task 6의 `renderConsultTab` 교체, import에 `formatPhone` 추가

**Interfaces — Consumes:** `sb`, `toast`, `fail`, `refreshConsultCount`, `renderShell`, 표 `consult_requests`

- [ ] **Step 1: import 줄 교체** — `import { escapeHtml, resizeTotal, randomParentCode, MAX_STEPS, formatPhone } from './logic.js';`
- [ ] **Step 2: `renderConsultTab` 교체**

```js
// ---------- 상담 신청 ----------
async function renderConsultTab(panel) {
  panel.innerHTML = '<p class="empty">불러오는 중…</p>';
  const { data, error } = await sb.from('consult_requests').select('*')
    .order('contacted', { ascending: true }).order('created_at', { ascending: false }).limit(300);
  if (error) {
    fail(error, '상담 신청을 불러오지 못했어요.');
    panel.innerHTML = '<p class="empty">상담 신청을 불러오지 못했어요. 새로고침해 주세요.</p>';
    return;
  }
  const waiting = data.filter(r => !r.contacted).length;
  panel.innerHTML = `
    <div class="toolbar"><h2>연락 기다리는 신청 ${waiting}건</h2></div>
    <div class="list">${data.map(r => `
      <div class="card consult ${r.contacted ? 'done' : ''}" data-consult="${r.id}">
        <label class="check" style="margin:0"><input type="checkbox" data-consult-toggle ${r.contacted ? 'checked' : ''} aria-label="연락 완료" /></label>
        <div>
          <div class="name">${escapeHtml(r.student_name)} <span class="line">· ${escapeHtml(r.school)} ${escapeHtml(r.grade)}</span></div>
          <div class="line">어머니 <a href="tel:${escapeHtml(r.mother_phone)}">${escapeHtml(formatPhone(r.mother_phone))}</a></div>
          <div class="line">신청 ${new Date(r.created_at).toLocaleString('ko-KR')}${r.contacted_at ? ` · 연락 완료 ${new Date(r.contacted_at).toLocaleString('ko-KR')}` : ''}</div>
          <div class="actions"><button class="btn-danger" type="button" data-consult-delete>삭제</button></div>
        </div>
      </div>`).join('') || '<p class="empty">아직 상담 신청이 없어요.</p>'}</div>`;

  panel.addEventListener('change', async e => {
    const box = e.target.closest('[data-consult-toggle]');
    if (!box) return;
    const id = Number(box.closest('[data-consult]').dataset.consult);
    const contacted = box.checked;
    const { error: err } = await sb.from('consult_requests')
      .update({ contacted, contacted_at: contacted ? new Date().toISOString() : null }).eq('id', id);
    if (err) { box.checked = !contacted; fail(err); return; }
    toast(contacted ? '연락 완료로 표시했어요' : '연락 대기로 되돌렸어요');
    await refreshConsultCount();
    renderShell();
  });
  panel.addEventListener('click', async e => {
    const btn = e.target.closest('[data-consult-delete]');
    if (!btn) return;
    if (!confirm('이 상담 신청을 삭제할까요? 되돌릴 수 없어요.')) return;
    const id = Number(btn.closest('[data-consult]').dataset.consult);
    const { error: err } = await sb.from('consult_requests').delete().eq('id', id);
    if (err) { fail(err, '삭제하지 못했어요.'); return; }
    toast('삭제했어요');
    await refreshConsultCount();
    renderShell();
  });
}
```

- [ ] **Step 3: 미리보기 확인** — 탭 숫자 = 대기 건수, "연결 테스트" 보임·번호 010-xxxx-xxxx·전화 링크, 체크 → 아래로·흐려짐·숫자 감소, 해제 → 되돌림, "연결 테스트" 삭제, 콘솔 에러 없음.
- [ ] **Step 4: Commit**

```bash
git add js/admin.js
git commit -m "feat(admin): 상담 신청 목록·연락 완료·삭제"
```

---

### Task 8: 관리자 — 공지 저장소 탭

**Files:** Replace `js/admin-library.js`

**Interfaces:**
- Consumes: `sb`, `toast`, `fail` (`admin-common.js`), `escapeHtml` (`logic.js`), 표 `courses`, `classes(course_id,total_steps)`, `course_snippets`, `notice_blocks`
- Produces: `export async function renderLibraryTab(panel)`

- [ ] **Step 1: `js/admin-library.js` 전체**

```js
import { sb, toast, fail } from './admin-common.js';
import { escapeHtml } from './logic.js';

const KINDS = [['now', '이번 시간 멘트'], ['next', '다음 시간 예고'], ['prep', '준비물']];
const lib = { courseId: null, open: new Set() };

export async function renderLibraryTab(panel) {
  panel.innerHTML = '<p class="empty">불러오는 중…</p>';
  const [crs, cls, blk] = await Promise.all([
    sb.from('courses').select('*').order('name'),
    sb.from('classes').select('id, course_id, total_steps'),
    sb.from('notice_blocks').select('*').order('sort_order').order('id')
  ]);
  const err = crs.error || cls.error || blk.error;
  if (err) { fail(err, '공지 저장소를 불러오지 못했어요.'); panel.innerHTML = '<p class="empty">불러오지 못했어요. 새로고침해 주세요.</p>'; return; }
  const courses = crs.data;
  if (!courses.some(c => c.id === lib.courseId)) lib.courseId = courses[0]?.id ?? null;
  let snippets = [];
  if (lib.courseId) {
    const sn = await sb.from('course_snippets').select('*').eq('course_id', lib.courseId).order('step').order('created_at');
    if (sn.error) { fail(sn.error, '멘트를 불러오지 못했어요.'); return; }
    snippets = sn.data;
  }
  const linked = cls.data.filter(c => c.course_id === lib.courseId).map(c => c.total_steps);
  const maxStep = Math.max(9, ...linked, ...snippets.map(s => s.step));
  const current = courses.find(c => c.id === lib.courseId);

  panel.innerHTML = `
    <div class="toolbar"><h2>공지 저장소</h2></div>
    <div class="card">
      <div class="grid2">
        <div class="field"><label for="lib-course">과정(책)</label>
          <select id="lib-course">${courses.map(c => `<option value="${c.id}" ${c.id === lib.courseId ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('') || '<option value="">과정이 없어요</option>'}</select>
        </div>
        <div class="field"><label for="lib-new-course">새 과정 이름</label><input id="lib-new-course" maxlength="80" placeholder="예: 도서관 수와 독서량" /></div>
      </div>
      <div class="actions"><button class="btn-ghost" type="button" data-lib="course-add">새 과정 추가</button></div>
      ${current ? `
      <div class="field"><label for="lib-course-name">이 과정 이름 바꾸기</label><input id="lib-course-name" maxlength="80" value="${escapeHtml(current.name)}" /></div>
      <div class="actions">
        <button class="btn-ghost" type="button" data-lib="course-rename">이름 저장</button>
        <button class="btn-danger" type="button" data-lib="course-delete">이 과정 삭제</button>
      </div>` : ''}
    </div>

    ${current ? `<div class="toolbar"><h2>${escapeHtml(current.name)} · 차시별 멘트</h2></div>
    ${Array.from({ length: maxStep }, (_, i) => stepBoxHtml(i + 1, snippets.filter(s => s.step === i + 1))).join('')}` : ''}

    <div class="toolbar"><h2>수강 안내문</h2></div>
    <p class="hint">공지 끝에 넣거나 뺄 문구예요. "수업료 안내"에 체크된 문구는 반의 수업료 주기에 맞는 차시에 자동으로 체크돼요.</p>
    <div class="list">${blk.data.map(blockHtml).join('')}</div>
    <div class="card" style="margin-top:14px">
      <h3 style="font-weight:800">새 수강 안내문</h3>
      <div class="field"><label for="blk-new-title">제목</label><input id="blk-new-title" maxlength="40" placeholder="예: 보강 안내" /></div>
      <div class="field"><label for="blk-new-body">문구</label><textarea id="blk-new-body" maxlength="1000" placeholder="▪️보강 안내: …"></textarea></div>
      <label class="check"><input type="checkbox" id="blk-new-fee" /> 수업료 안내 (주기에 맞으면 자동 체크)</label>
      <div class="actions"><button class="btn" type="button" data-lib="block-add">안내문 추가</button></div>
    </div>`;

  panel.addEventListener('change', e => {
    if (e.target.id === 'lib-course') { lib.courseId = Number(e.target.value); lib.open.clear(); renderLibraryTab(panel); }
  });
  panel.addEventListener('toggle', e => {
    const d = e.target.closest('details[data-step]');
    if (!d) return;
    const s = Number(d.dataset.step);
    if (d.open) lib.open.add(s); else lib.open.delete(s);
  }, true);
  panel.addEventListener('click', e => onLibClick(e, panel));
}

function stepBoxHtml(step, items) {
  return `
  <details class="step-box" data-step="${step}" ${lib.open.has(step) ? 'open' : ''}>
    <summary>${step}차시 <span class="meta">· 저장된 멘트 ${items.length}개</span></summary>
    ${KINDS.map(([kind, label]) => `
      <div class="kind-title">${label}</div>
      ${items.filter(s => s.kind === kind).map(s => `
        <div class="snip" data-snip="${s.id}">
          <div class="field" style="margin-top:0"><textarea aria-label="${label}">${escapeHtml(s.body)}</textarea></div>
          <div class="actions" style="margin-top:8px">
            <button class="btn-ghost" type="button" data-lib="snip-save">고친 내용 저장</button>
            <button class="btn-danger" type="button" data-lib="snip-del">삭제</button>
          </div>
        </div>`).join('')}
      <div class="snip">
        <div class="field" style="margin-top:0"><textarea id="new-${step}-${kind}" placeholder="새 ${label}" aria-label="새 ${label}"></textarea></div>
        <div class="actions" style="margin-top:8px"><button class="btn" type="button" data-lib="snip-add" data-step="${step}" data-kind="${kind}">추가</button></div>
      </div>`).join('')}
  </details>`;
}

function blockHtml(b) {
  return `
  <div class="card" data-block="${b.id}">
    <div class="grid2">
      <div class="field" style="margin-top:0"><label>제목</label><input name="title" maxlength="40" value="${escapeHtml(b.title)}" /></div>
      <div class="field" style="margin-top:0"><label>순서 (작을수록 위)</label><input name="sort_order" inputmode="numeric" value="${b.sort_order}" /></div>
    </div>
    <div class="field"><label>문구</label><textarea name="body" maxlength="1000">${escapeHtml(b.body)}</textarea></div>
    <label class="check"><input type="checkbox" name="is_fee" ${b.is_fee ? 'checked' : ''} /> 수업료 안내 (주기에 맞으면 자동 체크)</label>
    <div class="actions">
      <button class="btn-ghost" type="button" data-lib="block-save">저장</button>
      <button class="btn-danger" type="button" data-lib="block-del">삭제</button>
    </div>
  </div>`;
}

async function onLibClick(e, panel) {
  const btn = e.target.closest('[data-lib]');
  if (!btn) return;
  const act = btn.dataset.lib;
  const rerender = () => renderLibraryTab(panel);

  if (act === 'course-add') {
    const name = document.getElementById('lib-new-course').value.trim();
    if (!name) { toast('새 과정 이름을 써 주세요'); return; }
    const { data, error } = await sb.from('courses').insert({ name }).select().single();
    if (error) { fail(error); return; }
    lib.courseId = data.id; lib.open.clear();
    toast('과정을 추가했어요. [반 관리]에서 이 과정을 쓰는 반을 골라 주세요.');
    rerender();
  } else if (act === 'course-rename') {
    const name = document.getElementById('lib-course-name').value.trim();
    if (!name) { toast('과정 이름을 써 주세요'); return; }
    const { error } = await sb.from('courses').update({ name }).eq('id', lib.courseId);
    if (error) { fail(error); return; }
    toast('이름을 바꿨어요'); rerender();
  } else if (act === 'course-delete') {
    if (!confirm('이 과정을 삭제할까요? 저장된 멘트도 모두 지워지고 되돌릴 수 없어요. (반과 보낸 공지는 남아요)')) return;
    const { error } = await sb.from('courses').delete().eq('id', lib.courseId);
    if (error) { fail(error, '삭제하지 못했어요.'); return; }
    lib.courseId = null; toast('삭제했어요'); rerender();
  } else if (act === 'snip-add') {
    const { step, kind } = btn.dataset;
    const body = document.getElementById(`new-${step}-${kind}`).value.trim();
    if (!body) { toast('멘트를 써 주세요'); return; }
    const { error } = await sb.from('course_snippets').insert({ course_id: lib.courseId, step: Number(step), kind, body });
    if (error) { fail(error); return; }
    lib.open.add(Number(step)); toast('멘트를 저장했어요'); rerender();
  } else if (act === 'snip-save') {
    const box = btn.closest('[data-snip]');
    const body = box.querySelector('textarea').value.trim();
    if (!body) { toast('빈 멘트는 저장할 수 없어요. 지우려면 [삭제]를 눌러 주세요.'); return; }
    const { error } = await sb.from('course_snippets').update({ body }).eq('id', Number(box.dataset.snip));
    if (error) { fail(error); return; }
    toast('저장했어요');
  } else if (act === 'snip-del') {
    if (!confirm('이 멘트를 삭제할까요?')) return;
    const box = btn.closest('[data-snip]');
    const { error } = await sb.from('course_snippets').delete().eq('id', Number(box.dataset.snip));
    if (error) { fail(error, '삭제하지 못했어요.'); return; }
    toast('삭제했어요'); rerender();
  } else if (act === 'block-add') {
    const title = document.getElementById('blk-new-title').value.trim();
    const body = document.getElementById('blk-new-body').value.trim();
    if (!title || !body) { toast('제목과 문구를 모두 써 주세요'); return; }
    const { error } = await sb.from('notice_blocks').insert({ title, body, is_fee: document.getElementById('blk-new-fee').checked, sort_order: 100 });
    if (error) { fail(error); return; }
    toast('안내문을 추가했어요'); rerender();
  } else if (act === 'block-save') {
    const card = btn.closest('[data-block]');
    const title = card.querySelector('[name=title]').value.trim();
    const body = card.querySelector('[name=body]').value.trim();
    const sortStr = card.querySelector('[name=sort_order]').value.trim();
    if (!title || !body) { toast('제목과 문구를 모두 써 주세요'); return; }
    if (!/^-?\d+$/.test(sortStr)) { toast('순서는 숫자로 써 주세요'); return; }
    const { error } = await sb.from('notice_blocks').update({
      title, body, sort_order: Number(sortStr), is_fee: card.querySelector('[name=is_fee]').checked
    }).eq('id', Number(card.dataset.block));
    if (error) { fail(error); return; }
    toast('저장했어요');
  } else if (act === 'block-del') {
    if (!confirm('이 안내문을 삭제할까요?')) return;
    const { error } = await sb.from('notice_blocks').delete().eq('id', Number(btn.closest('[data-block]').dataset.block));
    if (error) { fail(error, '삭제하지 못했어요.'); return; }
    toast('삭제했어요'); rerender();
  }
}
```

- [ ] **Step 2: 미리보기 확인**
  - 과정 5개, 첫 과정 선택, 1~9차시 상자(눌러서 펼침).
  - 4차시 펼침 → 이번 시간 멘트 추가 → 다시 그려져도 4차시 펼쳐진 채 → 고쳐서 [고친 내용 저장] → 삭제.
  - 새 과정 "검사 과정" 추가 → 이름 바꾸기 → 삭제.
  - 수강 안내문: 기존 "수업료 안내" 보임(수업료 체크). **[원장님]** 실제 계좌·금액 문구로 고쳐 저장(Claude가 계좌를 입력하지 않음). 새 안내문 "보강 안내" 추가 → 순서 바꿔 저장 → 삭제.
  - 콘솔 에러 없음.
- [ ] **Step 3: Commit**

```bash
git add js/admin-library.js
git commit -m "feat(admin): 공지 저장소 — 과정·차시별 멘트·수강 안내문"
```

---

### Task 9: 관리자 — 공지 만들기 탭 + 수업 사진

**Files:** Replace `js/admin-compose.js`

**Interfaces:**
- Consumes: `sb`, `toast`, `fail`; `escapeHtml`, `koreanDate`, `feeDue`, `composeNotice`, `fitSize`, `MAX_PHOTOS_PER_UPLOAD` (`logic.js`); 표 `classes`, `course_snippets`, `notice_blocks`, `sent_notices`, `lesson_photos`; 보관함 `lesson-photos`
- Produces: `export async function renderComposeTab(panel)`

- [ ] **Step 1: `js/admin-compose.js` 전체**

```js
import { sb, toast, fail } from './admin-common.js';
import { escapeHtml, koreanDate, feeDue, composeNotice, fitSize, MAX_PHOTOS_PER_UPLOAD } from './logic.js';

const KINDS = [['now', '이번 시간'], ['next', '다음 시간'], ['prep', '준비물']];
const cmp = { classId: null, step: null, dateText: null, draft: null };

export async function renderComposeTab(panel) {
  panel.innerHTML = '<p class="empty">불러오는 중…</p>';
  const cls = await sb.from('classes').select('*').order('sort_order').order('id');
  if (cls.error) { fail(cls.error, '반 목록을 불러오지 못했어요.'); return; }
  const classes = cls.data;
  if (!classes.length) { panel.innerHTML = '<p class="empty">먼저 [반 관리]에서 반을 추가해 주세요.</p>'; return; }
  if (!classes.some(c => c.id === cmp.classId)) { cmp.classId = classes[0].id; cmp.step = null; cmp.draft = null; }
  const c = classes.find(x => x.id === cmp.classId);
  if (cmp.step === null || cmp.step > c.total_steps) cmp.step = Math.max(1, c.current_step || 1);
  if (!cmp.dateText) cmp.dateText = koreanDate(new Date());

  const [sn, blk, sent, ph] = await Promise.all([
    c.course_id
      ? sb.from('course_snippets').select('*').eq('course_id', c.course_id).eq('step', cmp.step).order('created_at')
      : Promise.resolve({ data: [], error: null }),
    sb.from('notice_blocks').select('*').order('sort_order').order('id'),
    sb.from('sent_notices').select('*').eq('class_id', c.id).order('created_at', { ascending: false }).limit(20),
    sb.from('lesson_photos').select('*').eq('class_id', c.id).eq('step', cmp.step).order('sort_order').order('id')
  ]);
  const err = sn.error || blk.error || sent.error || ph.error;
  if (err) { fail(err, '불러오지 못했어요.'); return; }
  const snippets = sn.data;
  const blocks = blk.data;
  const draft = cmp.draft;

  let photoUrls = [];
  if (ph.data.length) {
    const { data: signed, error: e2 } = await sb.storage.from('lesson-photos').createSignedUrls(ph.data.map(p => p.path), 3600);
    if (e2) fail(e2, '사진 미리보기를 불러오지 못했어요.');
    photoUrls = ph.data.map((p, i) => ({ ...p, url: signed?.[i]?.signedUrl || '' }));
  }

  const kindHtml = (kind, label) => {
    const list = snippets.filter(s => s.kind === kind);
    const text = draft ? draft[kind] : (list[0]?.body ?? '');
    return `
      <div class="box">
        <h4>${label}</h4>
        ${list.map((s, i) => `
          <label class="opt"><input type="radio" name="pick-${kind}" value="${s.id}" ${!draft && i === 0 ? 'checked' : ''} /><span>${escapeHtml(s.body)}</span></label>`).join('')}
        ${list.length ? '' : `<p class="hint">${c.course_id ? '이 차시에 저장된 멘트가 없어요. 아래에 쓰고 [새 멘트로 저장]하면 다음부터 골라 쓸 수 있어요.' : '이 반에 과정이 정해지지 않았어요. [반 관리]에서 과정을 골라 주세요.'}</p>`}
        <div class="field"><label for="txt-${kind}">${label} (고쳐 쓸 수 있어요)</label><textarea id="txt-${kind}" data-kind="${kind}">${escapeHtml(text)}</textarea></div>
        <div class="actions"><button class="btn-ghost" type="button" data-cmp="save-snippet" data-kind="${kind}" ${c.course_id ? '' : 'disabled'}>새 멘트로 저장</button></div>
      </div>`;
  };

  const checkedBlock = b => draft ? draft.blocks.includes(b.id) : (b.is_fee && feeDue(cmp.step, c.fee_every));

  panel.innerHTML = `
    <div class="toolbar"><h2>공지 만들기</h2></div>
    <div class="card">
      <div class="grid3">
        <div class="field"><label for="cmp-class">반</label>
          <select id="cmp-class">${classes.map(x => `<option value="${x.id}" ${x.id === c.id ? 'selected' : ''}>${escapeHtml(x.day)} ${escapeHtml(x.time)} · ${escapeHtml(x.title)}</option>`).join('')}</select></div>
        <div class="field"><label for="cmp-step">차시</label>
          <select id="cmp-step">${Array.from({ length: c.total_steps }, (_, i) => `<option value="${i + 1}" ${i + 1 === cmp.step ? 'selected' : ''}>${i + 1}차시${i + 1 === c.current_step ? ' (현재)' : ''}</option>`).join('')}</select></div>
        <div class="field"><label for="cmp-date">날짜</label><input id="cmp-date" value="${escapeHtml(cmp.dateText)}" /></div>
      </div>
    </div>

    ${KINDS.map(([k, l]) => kindHtml(k, l)).join('')}

    <div class="box">
      <h4>수강 안내문 (넣기/빼기)</h4>
      ${blocks.map(b => `<label class="opt"><input type="checkbox" data-block="${b.id}" ${checkedBlock(b) ? 'checked' : ''} /><span><strong>${escapeHtml(b.title)}</strong>${b.is_fee && feeDue(cmp.step, c.fee_every) ? ' · 이번 차시 자동 체크' : ''}<br>${escapeHtml(b.body)}</span></label>`).join('') || '<p class="hint">[공지 저장소]에서 수강 안내문을 추가할 수 있어요.</p>'}
    </div>

    <div class="box">
      <h4>${cmp.step}차시 수업 사진 ${photoUrls.length}장 (그 반 학부모만 코드로 볼 수 있어요)</h4>
      <input type="file" id="cmp-photos" accept="image/*" multiple hidden />
      <div class="actions" style="margin-top:0"><button class="btn" type="button" data-cmp="pick-photos">사진 올리기 (한 번에 ${MAX_PHOTOS_PER_UPLOAD}장까지)</button></div>
      <p class="hint" id="cmp-photo-status"></p>
      <div class="thumbs">${photoUrls.map(p => `<div class="thumb" data-photo="${p.id}" data-path="${escapeHtml(p.path)}">${p.url ? `<img src="${escapeHtml(p.url)}" alt="${cmp.step}차시 사진" />` : '<p class="hint">미리보기 없음</p>'}<button type="button" data-cmp="del-photo">삭제</button></div>`).join('')}</div>
    </div>

    <div class="box">
      <h4>완성된 공지 미리보기</h4>
      <div class="preview" id="cmp-preview"></div>
      <div class="actions"><button class="btn" type="button" data-cmp="copy">복사하고 기록</button></div>
      <p class="hint">복사한 뒤 단톡방에 붙여 넣으세요. 같은 글이 홈페이지의 ${cmp.step}차시 안내(학부모 코드로 열람)에도 저장돼요.</p>
    </div>

    <div class="toolbar"><h2>이 반이 보낸 공지 (최근 20개)</h2></div>
    <div class="list">${sent.data.map(s => `
      <details class="step-box"><summary>${s.step}차시 · ${new Date(s.created_at).toLocaleString('ko-KR')}</summary><div class="preview" style="margin-top:8px">${escapeHtml(s.body)}</div></details>`).join('') || '<p class="empty">아직 보낸 공지가 없어요.</p>'}</div>`;

  const ctx = { c, snippets, blocks };
  updatePreview(ctx);

  panel.addEventListener('input', () => updatePreview(ctx));
  panel.addEventListener('change', e => onComposeChange(e, panel, ctx));
  panel.addEventListener('click', e => onComposeClick(e, panel, ctx));
}

function readDraft() {
  const get = k => document.getElementById(`txt-${k}`)?.value ?? '';
  return {
    now: get('now'), next: get('next'), prep: get('prep'),
    blocks: Array.from(document.querySelectorAll('[data-block]:checked')).map(el => Number(el.dataset.block))
  };
}

function currentText(ctx) {
  const d = readDraft();
  return composeNotice({
    dateText: document.getElementById('cmp-date').value.trim(),
    step: cmp.step, now: d.now, next: d.next, prep: d.prep,
    blocks: ctx.blocks.filter(b => d.blocks.includes(b.id)).map(b => b.body)
  });
}

function updatePreview(ctx) {
  const el = document.getElementById('cmp-preview');
  if (el) el.textContent = currentText(ctx);
}

function onComposeChange(e, panel, ctx) {
  const t = e.target;
  if (t.id === 'cmp-class') { cmp.classId = Number(t.value); cmp.step = null; cmp.draft = null; renderComposeTab(panel); return; }
  if (t.id === 'cmp-step') { cmp.step = Number(t.value); cmp.draft = null; renderComposeTab(panel); return; }
  if (t.id === 'cmp-date') { cmp.dateText = t.value.trim(); return; }
  if (t.id === 'cmp-photos') { uploadPhotos(Array.from(t.files || []), panel, ctx); return; }
  const m = t.name?.match(/^pick-(now|next|prep)$/);
  if (m) {
    const s = ctx.snippets.find(x => x.id === Number(t.value));
    if (s) document.getElementById(`txt-${m[1]}`).value = s.body;
  }
  updatePreview(ctx);
}

async function onComposeClick(e, panel, ctx) {
  const btn = e.target.closest('[data-cmp]');
  if (!btn) return;
  const act = btn.dataset.cmp;
  const { c } = ctx;
  if (act === 'save-snippet') {
    const kind = btn.dataset.kind;
    const body = document.getElementById(`txt-${kind}`).value.trim();
    if (!body) { toast('저장할 멘트를 써 주세요'); return; }
    const { error } = await sb.from('course_snippets').insert({ course_id: c.course_id, step: cmp.step, kind, body });
    if (error) { fail(error); return; }
    cmp.draft = readDraft();
    toast('새 멘트로 저장했어요');
    renderComposeTab(panel);
  } else if (act === 'copy') {
    const text = currentText(ctx);
    try { await navigator.clipboard.writeText(text); } catch { window.prompt('아래 공지를 복사해 주세요.', text); }
    const notes = { ...(c.lesson_notes || {}), [String(cmp.step)]: text };
    const [r1, r2] = await Promise.all([
      sb.from('sent_notices').insert({ class_id: c.id, step: cmp.step, body: text }),
      sb.from('classes').update({ lesson_notes: notes }).eq('id', c.id)
    ]);
    if (r1.error || r2.error) { fail(r1.error || r2.error, '복사는 됐지만 기록하지 못했어요. 다시 눌러 주세요.'); return; }
    cmp.draft = null;
    toast('복사하고 기록했어요. 단톡방에 붙여 넣으세요.');
    renderComposeTab(panel);
  } else if (act === 'pick-photos') {
    document.getElementById('cmp-photos').click();
  } else if (act === 'del-photo') {
    if (!confirm('이 사진을 삭제할까요?')) return;
    const box = btn.closest('[data-photo]');
    const { error: e1 } = await sb.storage.from('lesson-photos').remove([box.dataset.path]);
    if (e1) { fail(e1, '사진을 지우지 못했어요.'); return; }
    const { error: e2 } = await sb.from('lesson_photos').delete().eq('id', Number(box.dataset.photo));
    if (e2) { fail(e2, '사진 기록을 지우지 못했어요.'); return; }
    cmp.draft = readDraft();
    toast('사진을 삭제했어요');
    renderComposeTab(panel);
  }
}

async function shrink(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const { w, h } = fitSize(bitmap.width, bitmap.height, 1600);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob 실패'))), 'image/jpeg', 0.82));
}

async function uploadPhotos(files, panel, ctx) {
  const status = document.getElementById('cmp-photo-status');
  if (!files.length) return;
  if (files.length > MAX_PHOTOS_PER_UPLOAD) {
    toast(`한 번에 ${MAX_PHOTOS_PER_UPLOAD}장까지 올릴 수 있어요. 나눠서 올려 주세요.`);
    return;
  }
  const { c } = ctx;
  let done = 0;
  const skipped = [];
  for (const file of files) {
    status.textContent = `${done + 1}/${files.length}장 올리는 중…`;
    let blob;
    try { blob = await shrink(file); } catch (e) { console.error(e); skipped.push(file.name); continue; }
    const path = `${c.id}/${cmp.step}/${crypto.randomUUID()}.jpg`;
    const { error: e1 } = await sb.storage.from('lesson-photos').upload(path, blob, { contentType: 'image/jpeg' });
    if (e1) { console.error(e1); skipped.push(file.name); continue; }
    const { error: e2 } = await sb.from('lesson_photos').insert({ class_id: c.id, step: cmp.step, path, sort_order: Date.now() % 2147483647 });
    if (e2) {
      console.error(e2);
      await sb.storage.from('lesson-photos').remove([path]);
      skipped.push(file.name);
      continue;
    }
    done += 1;
  }
  cmp.draft = readDraft();
  toast(skipped.length ? `${done}장 올렸어요. ${skipped.length}장은 올리지 못했어요(형식 확인).` : `${done}장 올렸어요`);
  renderComposeTab(panel);
}
```

- [ ] **Step 2: 테스트** — `node --test tests/` → PASS
- [ ] **Step 3: 미리보기 확인**
  - 반 선택 기본 첫 반, 차시 기본 현재 차시, 날짜 오늘.
  - [공지 저장소]에서 1번 반 과정 4차시에 now/next/prep 멘트 하나씩 넣어 두고 → 1번 반·4차시 선택 → 첫 멘트 자동 선택, 미리보기가 `M월 D일 #4차시` 꼴, 수업료 안내 자동 체크(주기 4). 5차시로 바꾸면 자동 체크 꺼짐.
  - 멘트 고쳐 쓰기 → 미리보기 바로 바뀜 → [새 멘트로 저장] → 고친 글이 그대로 남아 있고 선택지가 하나 늘어남.
  - 사진: 작은 JPEG 3장 선택 → "3장 올렸어요" → 썸네일 3개. 11장 선택 → 거절 문구. 하나 삭제 → 2장.
  - 공개 페이지에서 1번 반 4차시 → 코드 1201 → 수업 사진 2장 보임, 누르면 크게 열림.
  - [복사하고 기록] → 토스트, 아래 "보낸 공지"에 추가, 공개 페이지 4차시 안내 = 같은 글.
  - 휴대폰 크기(`resize_window mobile`)에서 가로 스크롤 없음.
  - 콘솔 에러 없음. 검사용 멘트·사진·보낸 공지는 확인 뒤 지움.
- [ ] **Step 4: Commit**

```bash
git add js/admin-compose.js
git commit -m "feat(admin): 공지 만들기 — 저장된 멘트 고르기·수강 안내문·수업료 자동 체크·사진 올리기"
```

---

### Task 10: Vercel 미리보기 → 원장님 확인 → 실제 반영

**Files:** 없음(배포)

- [ ] **Step 1: Vercel 연결 확인** — 원장님께 Vercel 대시보드 → 이 사이트 프로젝트 → Settings → Git에 `beautyhyon02-boop/beomdavinci-site` 연결 여부 확인 요청. 연결이 없으면 이 단계에서 방법을 따로 정한다.
- [ ] **Step 2: [원장님 승인 후] 작업 가지 올리기** — `git push -u origin stage1-admin` → Vercel 미리보기 주소 생성.
- [ ] **Step 3: [원장님] Supabase Authentication → URL Configuration → Site URL `https://davinci-school.app`.**
- [ ] **Step 4: 미리보기 주소에서 Task 5~9 확인 항목 재확인** — 특히 `/admin`(확장자 없이), 휴대폰 크기에서 두 페이지 모두 가로 스크롤 없음, 사진이 학부모 화면에서 열림.
- [ ] **Step 5: [원장님 확인 후] main에 합치고 올리기**

```bash
git checkout main
git merge --no-ff stage1-admin -m "1단계: 반·진도·정원 관리, 차시 공지 저장소·사진, 상담 신청, 진한 민트 디자인"
git push origin main
```
- [ ] **Step 6: https://davinci-school.app 과 /admin 에서 최종 확인.**

---

## 자기 점검 (작성자)

- 설계서 대응: 반 관리·진도·전체 차시 규칙(T2 트리거, T1 `resizeTotal`, T6), 정원 배지(T1·T5·T6), 코드 비공개·입력 횟수 제한·잠금 풀기(T2·T3·T5·T6), 상담 4칸·스팸(T1·T2·T5·T7), 공지 저장소(T2·T8), 공지 만들기·수업료 자동 체크·보낸 공지 기록·학부모 안내 연동(T1·T9), 사진 비공개·학부모만·1시간 주소·반 삭제 시 파일 삭제(T2·T5·T6·T9), 초상권 동의(T2 표, T3 테스트, T5 함수·코드 창, T6 명단·지우기), 원장 단일 계정·가입 끔(T3), 진한 민트·Pretendard(T4·T6 admin.html), 브랜치→미리보기→main(T10), 공개 저장소에 계좌 없음(T2 Step 5, T8 Step 2).
- 이름 일치: `get_lesson_notes` 반환 `{status, notes}`(T2) ↔ Edge Function(T5) ↔ rls 테스트(T3). `lesson-guide` 반환 `{status, notes, photos}`(T5) ↔ `public.js`. `renderLibraryTab(panel)`/`renderComposeTab(panel)`(T6 임시 ↔ T8·T9). `state`, `sb`, `toast`, `fail`(T6 `admin-common.js`) ↔ T7·T8·T9. `formatPhone`(T1) ↔ T7.
