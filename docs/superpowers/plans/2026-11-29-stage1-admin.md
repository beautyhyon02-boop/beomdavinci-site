# 1단계 — 반·진도·정원 관리 + 상담 신청 + 밝은 디자인 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 범어다빈치스쿨 공개 홈페이지의 반 정보·진도·정원·상담 신청을 Supabase에 저장하고, 원장님 전용 `/admin` 화면에서 고치면 모든 방문자에게 바로 보이게 한다. 색은 민트, 글자체는 Pretendard.

**Architecture:** 빌드 도구 없는 정적 사이트(Vercel) 그대로. 브라우저에서 ES module로 supabase-js(CDN)를 불러 Supabase에 직접 붙는다. 공개 데이터는 보안 함수(RPC) `list_public_classes`·`get_lesson_notes`로만 나가고, 원본 표(`classes`, `consult_requests`)는 RLS로 관리자만 읽고 고친다. 화면 로직 중 순수 계산은 `js/logic.js`로 빼서 `node --test`로 검사한다.

**Tech Stack:** HTML/CSS/바닐라 JS(ES modules), `@supabase/supabase-js@2.49.4`(jsdelivr `+esm`), Supabase(Postgres·Auth·RLS), Supabase CLI(`npx supabase@2.104.0`), Node 24 `node:test`, Pretendard v1.3.9(jsdelivr), Vercel 정적 배포.

**Spec:** `docs/superpowers/specs/2026-11-29-stage1-admin-design.md`

## Global Constraints

- 저장소: `C:\Users\beaut\OneDrive\바탕 화면\beomdavinci-site`, 작업 가지 `stage1-admin`. **`main`에 직접 올리지 않는다**(main = 실제 사이트).
- 빌드 단계·`package.json` 추가 금지(Vercel이 정적 파일로 계속 서빙해야 함). Node 24는 확장자 `.js`의 ESM 문법을 자동 인식하므로 테스트에 package.json 불필요.
- 외부 스크립트는 정확한 버전으로만: `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm`, Pretendard `https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css`.
- 페이지에 들어가도 되는 키는 Supabase URL과 anon key뿐. service_role 키는 어떤 파일에도 쓰지 않는다.
- 화면에 넣는 DB 값은 전부 `escapeHtml`을 거친다.
- 색: 바탕 `#F2FAF6`, 포인트 `#2F9E6E`, 카드 `#FFFFFF`, 남은 자리 배지 `#FFF1D6`/`#8A5A00`.
- 상담 신청 칸은 학생 이름·학교·학년·어머니 연락처 4개만.
- 전체 차시 범위 1~60. 줄이면 현재 차시를 새 전체 차시로 낮추고, 차시별 안내는 지우지 않는다.
- 정원이 비어 있으면(null) 남은 자리 배지를 표시하지 않는다. 남은 자리 0이면 "마감".
- 문구 말투: 학부모 화면은 "~습니다/~해 주세요", 관리자 화면은 짧게 "저장했어요".
- 마우스 올림(hover)으로만 보이는 정보 금지(태블릿 사용).
- Windows: `python3` 없음 → `python -X utf8`. Bash heredoc에 역슬래시 넣지 말 것.

## 파일 구조

| 파일 | 할 일 |
|---|---|
| `js/logic.js` (새) | 순수 함수: `escapeHtml`, `seatsBadge`, `stepStateText`, `resizeTotal`, `normalizePhone`, `validateConsult`, `buildKakaoNotice`, `randomParentCode` |
| `tests/logic.test.js` (새) | 위 함수 단위 테스트 |
| `supabase/migrations/20261129000001_stage1.sql` (새) | 표·RLS·함수·트리거 |
| `supabase/migrations/20261129000002_seed_classes.sql` (새) | 지금 5개 반 첫 데이터 |
| `js/config.js` (새) | `SUPABASE_URL`, `SUPABASE_ANON_KEY` |
| `tests/rls.test.js` (새) | 실제 Supabase에 anon으로 붙어 권한 확인 |
| `css/theme.css` (새) | 두 페이지 공용: 색 토큰·글꼴·버튼·입력칸·배지 |
| `index.html` (수정) | 민트 스타일, 상담 문구, 옛 `<script>` 통째로 → `js/public.js` |
| `js/public.js` (새) | 반 카드·학부모 코드·상담 신청 |
| `admin.html` (새) | 관리자 페이지 틀과 스타일 |
| `js/admin.js` (새) | 로그인·반 관리·상담 신청 탭 |
| `.claude/launch.json` (다빈치스쿨 쪽) | 미리보기용 로컬 서버 설정 |

---

### Task 1: 순수 로직 모듈 (TDD)

**Files:**
- Create: `js/logic.js`
- Test: `tests/logic.test.js`

**Interfaces:**
- Produces:
  - `escapeHtml(str: any): string`
  - `seatsBadge(capacity: number|null, enrolled: number): null | { text: string, full: boolean }`
  - `stepStateText(current: number, total: number): string`
  - `resizeTotal(current: number, total: number, delta: number): { total: number, current: number }`
  - `normalizePhone(value: any): string`
  - `validateConsult(input: {student_name, school, grade, mother_phone}): { value: {...}, errors: {[field]: string} }`
  - `buildKakaoNotice(cls: {day, time, title, current_step}, note: string): string`
  - `randomParentCode(used: Set<string>): string`
  - 상수 `MAX_STEPS = 60`

- [ ] **Step 1: 실패하는 테스트 쓰기** — `tests/logic.test.js`

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_STEPS, escapeHtml, seatsBadge, stepStateText, resizeTotal,
  normalizePhone, validateConsult, buildKakaoNotice, randomParentCode
} from '../js/logic.js';

test('escapeHtml은 태그와 따옴표를 바꾼다', () => {
  assert.equal(escapeHtml(`<b a="x">'&`), '&lt;b a=&quot;x&quot;&gt;&#39;&amp;');
  assert.equal(escapeHtml(null), '');
});

test('seatsBadge: 정원 없음이면 null', () => {
  assert.equal(seatsBadge(null, 3), null);
  assert.equal(seatsBadge(undefined, 0), null);
});
test('seatsBadge: 남은 자리 숫자', () => {
  assert.deepEqual(seatsBadge(8, 6), { text: '2자리 남음', full: false });
});
test('seatsBadge: 0 이하이면 마감', () => {
  assert.deepEqual(seatsBadge(8, 8), { text: '마감', full: true });
  assert.deepEqual(seatsBadge(8, 10), { text: '마감', full: true });
});

test('stepStateText', () => {
  assert.equal(stepStateText(0, 9), '개강 전');
  assert.equal(stepStateText(3, 11), '3/11차시 진행');
});

test('resizeTotal: 늘리면 현재 차시 그대로', () => {
  assert.deepEqual(resizeTotal(3, 9, 2), { total: 11, current: 3 });
});
test('resizeTotal: 줄여서 현재보다 작아지면 현재를 낮춤', () => {
  assert.deepEqual(resizeTotal(9, 9, -1), { total: 8, current: 8 });
});
test('resizeTotal: 1~MAX_STEPS 범위', () => {
  assert.deepEqual(resizeTotal(0, 1, -1), { total: 1, current: 0 });
  assert.deepEqual(resizeTotal(5, MAX_STEPS, 1), { total: MAX_STEPS, current: 5 });
});

test('normalizePhone은 숫자만 남긴다', () => {
  assert.equal(normalizePhone('010-1234 5678'), '01012345678');
});

test('validateConsult: 정상', () => {
  const r = validateConsult({ student_name: ' 홍길동 ', school: '범어초', grade: '초5', mother_phone: '010-1234-5678' });
  assert.deepEqual(r.errors, {});
  assert.deepEqual(r.value, { student_name: '홍길동', school: '범어초', grade: '초5', mother_phone: '01012345678' });
});
test('validateConsult: 빈 칸과 잘못된 번호', () => {
  const r = validateConsult({ student_name: '', school: '', grade: '', mother_phone: '02-123' });
  assert.deepEqual(Object.keys(r.errors).sort(), ['grade', 'mother_phone', 'school', 'student_name']);
});
test('validateConsult: 길이 제한', () => {
  const r = validateConsult({ student_name: '가'.repeat(31), school: '가'.repeat(41), grade: '가'.repeat(21), mother_phone: '01012345678' });
  assert.deepEqual(Object.keys(r.errors).sort(), ['grade', 'school', 'student_name']);
});

test('buildKakaoNotice: 진행 중', () => {
  const text = buildKakaoNotice({ day: '수요일', time: '오후 7시', title: '평균의 종말', current_step: 2 }, '토론 준비');
  assert.equal(text, '[범어다빈치스쿨]\n수요일 오후 7시 · 평균의 종말\n2차시 안내\n토론 준비\n카카오 문의: http://pf.kakao.com/_xfxhhZX/chat');
});
test('buildKakaoNotice: 개강 전·안내 없음', () => {
  assert.match(buildKakaoNotice({ day: '토', time: '10시', title: 'A', current_step: 0 }, ''), /차시 안내 준비중\n현재 진행 차시가 아직 설정되지 않았습니다\./);
  assert.match(buildKakaoNotice({ day: '토', time: '10시', title: 'A', current_step: 1 }, '  '), /오늘 수업 안내 내용이 아직 입력되지 않았습니다\./);
});

test('randomParentCode: 4자리이고 쓰던 코드와 안 겹침', () => {
  const used = new Set(['1234']);
  for (let i = 0; i < 200; i++) {
    const c = randomParentCode(used);
    assert.match(c, /^\d{4}$/);
    assert.notEqual(c, '1234');
  }
});
```

- [ ] **Step 2: 실패 확인**

Run: `cd "/c/Users/beaut/OneDrive/바탕 화면/beomdavinci-site" && node --test tests/`
Expected: FAIL — `Cannot find module ... js/logic.js`

- [ ] **Step 3: 구현** — `js/logic.js`

```js
export const MAX_STEPS = 60;
const KAKAO_URL = 'http://pf.kakao.com/_xfxhhZX/chat';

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

export function buildKakaoNotice(cls, note) {
  const step = Number(cls.current_step) || 0;
  const head = `${cls.day} ${cls.time} · ${cls.title}`;
  const stepLine = step > 0 ? `${step}차시 안내` : '차시 안내 준비중';
  const body = step > 0
    ? (String(note ?? '').trim() || '오늘 수업 안내 내용이 아직 입력되지 않았습니다.')
    : '현재 진행 차시가 아직 설정되지 않았습니다.';
  return `[범어다빈치스쿨]\n${head}\n${stepLine}\n${body}\n카카오 문의: ${KAKAO_URL}`;
}

export function randomParentCode(used) {
  for (let i = 0; i < 500; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    if (!used.has(code)) return code;
  }
  throw new Error('사용 가능한 코드가 없습니다');
}
```

- [ ] **Step 4: 통과 확인**

Run: `node --test tests/`
Expected: 모든 테스트 PASS

- [ ] **Step 5: Commit**

```bash
git add js/logic.js tests/logic.test.js
git commit -m "feat: 화면 계산 로직(남은 자리·차시·상담 검사·카톡 문구) + 테스트"
```

---

### Task 2: 데이터베이스 마이그레이션 파일

**Files:**
- Create: `supabase/migrations/20261129000001_stage1.sql`
- Create: `supabase/migrations/20261129000002_seed_classes.sql`

**Interfaces:**
- Produces (DB):
  - 표 `public.classes(id bigint, day, time, type, title, subtitle text, curriculum text[], total_steps int, current_step int, capacity int null, enrolled int, is_visible bool, sort_order int, parent_code text, lesson_notes jsonb, updated_at)`
  - 표 `public.consult_requests(id, student_name, school, grade, mother_phone, contacted bool, contacted_at, created_at)`
  - 표 `public.admins(user_id uuid)`
  - RPC `is_admin() → boolean`
  - RPC `list_public_classes() → setof (id, day, time, type, title, subtitle, curriculum, total_steps, current_step, capacity, enrolled, sort_order)` — 숨김 반 제외, sort_order·id 순
  - RPC `get_lesson_notes(p_class_id bigint, p_code text) → jsonb|null` — 코드가 맞을 때만 `{ "1": "...", ... }`(전체 차시 이하 키만)

- [ ] **Step 1: `supabase/migrations/20261129000001_stage1.sql` 작성**

```sql
-- 1단계: 반·진도·정원, 상담 신청, 관리자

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

-- 전체 차시를 줄이면 현재 차시를 자동으로 낮춘다(안내는 그대로 둠)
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

create or replace function public.get_lesson_notes(p_class_id bigint, p_code text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select jsonb_object_agg(k, v)
       from jsonb_each(c.lesson_notes) as e(k, v)
      where k ~ '^[0-9]+$' and k::int between 1 and c.total_steps),
    '{}'::jsonb)
  from public.classes c
  where c.id = p_class_id and c.is_visible and c.parent_code = p_code;
$$;

grant execute on function public.list_public_classes() to anon, authenticated;
grant execute on function public.get_lesson_notes(bigint, text) to anon, authenticated;
grant execute on function public.is_admin() to authenticated;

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

- [ ] **Step 2: `supabase/migrations/20261129000002_seed_classes.sql` 작성** (지금 사이트 `defaultClasses` 그대로, 코드 1201~1205, 정원 비움)

```sql
insert into public.classes (day, time, type, title, subtitle, curriculum, total_steps, current_step, capacity, enrolled, sort_order, parent_code) values
('수요일', '오후 7시', '초등탐구', '왜 세계의 절반은 굶주리나',
 '독서연계 인문 탐구반 · 세계 식량 불평등을 중심으로 질문을 확장하는 수업',
 array['책의 핵심 문제의식을 이해하고 식량 불평등의 구조를 파악합니다.','자료 읽기와 토론을 통해 원인과 대안을 비교합니다.','탐구노트와 보고서 형식으로 생각을 정리합니다.'],
 9, 3, null, 0, 1, '1201'),
('금요일', '오후 7시', '초등탐구', '평균의 종말',
 '독서연계 인문 탐구반 · 개인화 시대의 사고 전환과 자기 이해를 돕는 수업',
 array['평균과 개별성의 개념을 사례 중심으로 이해합니다.','나에게 맞는 학습 방식과 강점을 언어로 표현해 봅니다.','읽기-토론-쓰기 흐름으로 사고력을 구조화합니다.'],
 9, 1, null, 0, 2, '1202'),
('토요일', '오전 10시', '중등탐구', 'AGI, 천사인가 악마인가?',
 '독서연계 자연 탐구반 · AI의 미래를 과학과 윤리 관점에서 다루는 수업',
 array['인공지능과 AGI의 개념을 기초부터 이해합니다.','기술 발전의 장점과 위험 요소를 찬반 토론으로 정리합니다.','미래 사회 변화에 대한 주제탐구 보고서로 확장합니다.'],
 9, 0, null, 0, 3, '1203'),
('토요일', '오후 2시', '중등탐구', '경제학의 역사',
 '독서연계 인문 탐구반 · 경제 개념이 시대마다 어떻게 발전했는지 살펴보는 수업',
 array['시대별 경제사상과 주요 개념의 흐름을 이해합니다.','책과 사례를 연결해 경제 개념이 어떻게 형성되었는지 정리합니다.','설명형 글쓰기와 발표 훈련으로 사고를 표현합니다.'],
 9, 0, null, 0, 4, '1204'),
('토요일', '오후 5시', '중등탐구', '생명공학 DNA',
 '교과탐구반 · 유전공학과 생명과학의 핵심 개념을 교과와 연결하는 수업',
 array['DNA, 유전자, 생명공학 기초 개념을 정확히 이해합니다.','교과 개념과 실제 사례를 연결해 심화 탐구를 진행합니다.','수행평가형 보고서와 발표 주제로 확장해 봅니다.'],
 9, 0, null, 0, 5, '1205');
```

- [ ] **Step 3: 시드 문구가 지금 사이트와 같은지 확인**

Run: `for t in "왜 세계의 절반은 굶주리나" "평균의 종말" "AGI, 천사인가 악마인가?" "경제학의 역사" "생명공학 DNA"; do grep -c "$t" index.html supabase/migrations/20261129000002_seed_classes.sql; done`
Expected: 각 제목이 두 파일 모두에서 1 이상

- [ ] **Step 4: Commit**

```bash
git add supabase/
git commit -m "feat(db): 반·상담 신청·관리자 표, RLS, 공개 함수, 첫 반 데이터"
```

---

### Task 3: Supabase 프로젝트 연결 (원장님과 함께) + 권한 검사

**Files:**
- Create: `js/config.js`
- Create: `tests/rls.test.js`

**Interfaces:**
- Consumes: Task 2의 RPC·표 이름
- Produces: `js/config.js` → `export const SUPABASE_URL: string; export const SUPABASE_ANON_KEY: string;`

- [ ] **Step 1: [원장님] Supabase 새 프로젝트 만들기** — supabase.com 로그인 → New project → 이름 `beomdavinci-site`, 지역 Northeast Asia (Seoul), DB 비밀번호는 원장님이 정해서 따로 적어 둠. Claude는 비밀번호를 받지도 입력하지도 않는다.
- [ ] **Step 2: [원장님] 새 가입 끄기** — Authentication → Sign In / Providers → "Allow new users to sign up" OFF.
- [ ] **Step 3: [원장님] CLI 로그인·연결** — 터미널에서 직접 실행(비밀번호·토큰 입력은 원장님):

```powershell
cd "C:\Users\beaut\OneDrive\바탕 화면\beomdavinci-site"
npx supabase@2.104.0 login
npx supabase@2.104.0 init
npx supabase@2.104.0 link --project-ref <프로젝트 ref>
npx supabase@2.104.0 db push
```
Expected: 마이그레이션 2개 적용 메시지. (`init`이 `supabase/config.toml`을 만든다. 이미 있는 migrations 폴더는 그대로.)

- [ ] **Step 4: `js/config.js` 작성** — 값은 Supabase → Project Settings → API의 Project URL, anon public key.

```js
export const SUPABASE_URL = 'https://<ref>.supabase.co';
export const SUPABASE_ANON_KEY = '<anon public key>';
```

- [ ] **Step 5: 권한 검사 테스트 쓰기** — `tests/rls.test.js`

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../js/config.js';

const H = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' };
const rest = (path, init = {}) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers || {}) } });
const rpc = (name, body = {}) => rest(`rpc/${name}`, { method: 'POST', body: JSON.stringify(body) });

test('anon은 classes 원본 표를 못 읽는다', async () => {
  const res = await rest('classes?select=*');
  const body = await res.json();
  assert.ok(!res.ok || (Array.isArray(body) && body.length === 0), JSON.stringify(body));
});

test('공개 목록에는 코드·안내가 없다', async () => {
  const res = await rpc('list_public_classes');
  assert.equal(res.status, 200);
  const rows = await res.json();
  assert.ok(rows.length > 0);
  for (const r of rows) {
    assert.ok(!('parent_code' in r));
    assert.ok(!('lesson_notes' in r));
    assert.ok(r.total_steps >= 1);
  }
});

test('틀린 코드면 안내가 null', async () => {
  const [first] = await (await rpc('list_public_classes')).json();
  const res = await rpc('get_lesson_notes', { p_class_id: first.id, p_code: 'abcd' });
  assert.equal(res.status, 200);
  assert.equal(await res.json(), null);
});

test('맞는 코드면 안내 객체(환경변수 있을 때만)', { skip: !process.env.TEST_CLASS_ID }, async () => {
  const res = await rpc('get_lesson_notes', { p_class_id: Number(process.env.TEST_CLASS_ID), p_code: process.env.TEST_CODE });
  const body = await res.json();
  assert.equal(typeof body, 'object');
  assert.notEqual(body, null);
});

test('잘못된 번호의 상담 신청은 거절', async () => {
  const res = await rest('consult_requests', { method: 'POST', body: JSON.stringify({ student_name: '검사', school: '검사', grade: '검사', mother_phone: '123' }) });
  assert.ok(!res.ok);
});

test('anon은 상담 신청 목록을 못 읽는다', async () => {
  const res = await rest('consult_requests?select=*');
  const body = await res.json();
  assert.ok(!res.ok || (Array.isArray(body) && body.length === 0));
});

test('anon은 연락 완료로 넣을 수 없다', async () => {
  const res = await rest('consult_requests', { method: 'POST', body: JSON.stringify({ student_name: '검사', school: '검사', grade: '검사', mother_phone: '01000000000', contacted: true }) });
  assert.ok(!res.ok);
});
```

- [ ] **Step 6: 실행**

Run: `node --test tests/`
Expected: 로직 테스트 전부 + rls 테스트 6개 PASS, 1개 SKIP. (FAIL이면 마이그레이션을 고쳐 새 마이그레이션 파일로 push — 이미 적용된 파일은 고치지 않는다.)

- [ ] **Step 7: [원장님] 관리자 계정 만들기** — Authentication → Users → Add user → Create new user, 이메일·비밀번호 입력(원장님), "Auto Confirm User" 체크. 그다음 SQL Editor에 실행:

```sql
insert into public.admins (user_id)
select id from auth.users where email = '<원장님 관리자 이메일>';
select count(*) from public.admins;  -- 1
```

- [ ] **Step 8: Commit**

```bash
git add js/config.js tests/rls.test.js supabase/config.toml
git commit -m "feat: Supabase 연결 설정과 권한 검사 테스트"
```

---

### Task 4: 민트 테마 + Pretendard (공개 페이지 모양만)

**Files:**
- Create: `css/theme.css`
- Modify: `index.html` (head의 `<meta>`, `<style>` 블록 1~318줄 부근 전체 교체, 409줄 상담 안내 문구)

**Interfaces:**
- Produces: CSS 클래스 `.wrap .btn .btn-ghost .btn-dark .btn-danger .field .hint .error .badge .b-type .b-seat .b-full .card` 와 토큰 `--primary --primary-strong --primary-soft --primary-faint --bg --card --line --text --sub --muted --seat-bg --seat-text --full-bg --full-text --danger --danger-soft --shadow --radius --focus --safe-bottom --maxw` (Task 5·6이 사용)

- [ ] **Step 1: `css/theme.css` 작성**

```css
@import url('https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css');

:root {
  --primary: #2F9E6E;
  --primary-strong: #1E7A53;
  --primary-soft: #DDF2E8;
  --primary-faint: #EEF8F3;
  --bg: #F2FAF6;
  --card: #FFFFFF;
  --line: #D6EEE2;
  --text: #14382A;
  --sub: #4F7565;
  --muted: #7A9A8B;
  --seat-bg: #FFF1D6;
  --seat-text: #8A5A00;
  --full-bg: #F1EFE8;
  --full-text: #5F5E5A;
  --danger: #C2413B;
  --danger-soft: #FCEBEB;
  --shadow: 0 6px 20px rgba(20, 56, 42, 0.06);
  --radius: 18px;
  --focus: 0 0 0 3px rgba(47, 158, 110, 0.28);
  --safe-bottom: calc(82px + env(safe-area-inset-bottom));
  --maxw: 780px;
}

* { margin: 0; padding: 0; box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
html { scroll-behavior: smooth; }
body {
  font-family: 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', system-ui, sans-serif;
  background: var(--bg); color: var(--text); line-height: 1.6;
}
a, button, input, textarea, select { font: inherit; }
a { color: inherit; text-decoration: none; }
button { border: none; background: none; cursor: pointer; color: inherit; }
input, textarea, select { outline: none; }
:focus-visible { box-shadow: var(--focus); border-radius: 12px; }
.wrap { width: min(calc(100% - 28px), var(--maxw)); margin: 0 auto; }

.btn, .btn-ghost, .btn-dark, .btn-danger {
  min-height: 48px; border-radius: 13px; padding: 12px 16px; font-weight: 700;
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  transition: transform .18s ease, background .18s ease;
}
.btn { background: var(--primary); color: #fff; }
.btn-ghost { background: var(--primary-soft); color: var(--primary-strong); }
.btn-dark { background: #FEE500; color: #3C1E1E; }
.btn-danger { background: var(--danger-soft); color: var(--danger); }
.btn:disabled { opacity: .6; cursor: default; }
.btn:active, .btn-ghost:active, .btn-dark:active, .btn-danger:active { transform: scale(0.98); }

.card { background: var(--card); border: 1px solid var(--line); border-radius: var(--radius); padding: 18px; box-shadow: var(--shadow); }

.field { margin-top: 14px; }
.field label { display: block; margin-bottom: 6px; font-size: 13px; color: var(--sub); font-weight: 700; }
.field input, .field textarea, .field select {
  width: 100%; padding: 14px; border-radius: 14px; background: #fff; color: var(--text);
  font-size: 16px; border: 1px solid var(--line);
}
.field textarea { min-height: 110px; resize: vertical; }
.hint { margin-top: 6px; font-size: 12px; color: var(--sub); line-height: 1.7; }
.error { margin-top: 6px; font-size: 12px; color: var(--danger); }

.badge { display: inline-flex; align-items: center; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; }
.b-type { background: var(--primary-soft); color: var(--primary-strong); }
.b-seat { background: var(--seat-bg); color: var(--seat-text); }
.b-full { background: var(--full-bg); color: var(--full-text); }

@media (prefers-reduced-motion: reduce) {
  * { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
}
```

- [ ] **Step 2: `index.html` head 수정** — `theme-color`를 `#F2FAF6`로, description을 아래로, `<style>` 바로 앞에 `<link rel="stylesheet" href="/css/theme.css" />` 추가.

```html
<meta name="theme-color" content="#F2FAF6" />
<meta name="description" content="범어다빈치스쿨 탐구보고서 전문 학원. 반별 커리큘럼, 진행 차시, 남은 자리, 상담 신청을 안내합니다." />
```

- [ ] **Step 3: `index.html`의 `<style>…</style>` 전체를 아래로 교체** (theme.css에 있는 공통 규칙과 쓰지 않는 관리자용 규칙은 뺌)

```css
<style>
  body { padding-bottom: var(--safe-bottom); }
  .skip-link { position: absolute; left: 12px; top: -100px; z-index: 3000; background: #fff; color: var(--text); padding: 10px 14px; border-radius: 10px; font-weight: 700; }
  .skip-link:focus { top: 12px; }

  .hero { padding: calc(34px + env(safe-area-inset-top)) 0 22px; background: var(--primary-faint); border-bottom: 1px solid var(--line); }
  .hero .eng { color: var(--primary); font-size: 12px; font-weight: 800; letter-spacing: .09em; margin-bottom: 6px; }
  .hero h1 { font-size: 29px; line-height: 1.28; letter-spacing: -.03em; font-weight: 800; }
  .hero p.lead { margin-top: 12px; color: var(--sub); font-size: 15px; line-height: 1.72; }
  .hero-actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 16px; }

  .notice { margin-top: 14px; background: var(--card); border: 1px solid var(--line); border-left: 4px solid var(--primary); border-radius: 0 12px 12px 0; padding: 12px 14px; font-size: 13px; color: var(--sub); display: flex; gap: 8px; align-items: flex-start; }
  .notice strong { color: var(--primary-strong); white-space: nowrap; }

  .section { padding-top: 26px; }
  .section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
  .section-title { font-size: 18px; font-weight: 800; color: var(--text); letter-spacing: -.01em; display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
  .section-head .section-title { margin-bottom: 0; }
  .section-desc { font-size: 13px; color: var(--sub); margin-bottom: 14px; line-height: 1.72; }
  .grid { display: grid; gap: 12px; }

  .pill-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  .pill { display: inline-flex; align-items: center; padding: 8px 11px; border-radius: 999px; background: var(--primary-soft); color: var(--primary-strong); font-size: 12px; font-weight: 700; }

  .course-card { background: var(--card); border: 1px solid var(--line); border-radius: 18px; padding: 18px; box-shadow: var(--shadow); }
  .course-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 10px; flex-wrap: wrap; }
  .course-badges { display: flex; gap: 6px; flex-wrap: wrap; }
  .time-tag { font-size: 13px; color: var(--primary); font-weight: 700; }
  .course-card h3 { font-size: 18px; line-height: 1.35; letter-spacing: -.02em; font-weight: 800; }
  .course-card .sub { margin-top: 6px; color: var(--sub); font-size: 13px; line-height: 1.7; }
  .course-card ul { list-style: none; margin-top: 12px; display: grid; gap: 8px; }
  .course-card li { padding-left: 14px; position: relative; font-size: 13px; color: var(--text); line-height: 1.7; }
  .course-card li::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--primary); position: absolute; left: 0; top: 9px; }

  .dots-header { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 14px 0 10px; }
  .dots-title { font-size: 13px; font-weight: 800; }
  .dots-state { font-size: 12px; color: var(--sub); }
  .dots-grid { display: flex; gap: 8px; flex-wrap: wrap; }
  .dot { width: 36px; height: 36px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 800; border: 2px solid transparent; }
  .dot.done { background: var(--primary); color: #fff; }
  .dot.current { background: #fff; color: var(--primary-strong); border-color: var(--primary); }
  .dot.wait { background: var(--primary-faint); color: var(--muted); }
  .step-chip { display: inline-flex; align-items: center; padding: 6px 10px; border-radius: 999px; background: var(--primary-soft); color: var(--primary-strong); font-size: 12px; font-weight: 700; margin-top: 10px; }
  .guide-note { margin-top: 10px; font-size: 12px; color: var(--sub); line-height: 1.65; }
  .load-error { text-align: center; }
  .load-error p { color: var(--sub); font-size: 14px; margin-bottom: 12px; }

  .program-card { padding: 16px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
  .program-card h3 { font-size: 15px; margin-bottom: 8px; font-weight: 800; }
  .program-card p { color: var(--sub); font-size: 13px; line-height: 1.72; }

  .roadmap { display: grid; gap: 10px; }
  .road-item { display: grid; grid-template-columns: 42px 1fr; gap: 12px; align-items: start; background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 14px; }
  .step-no { width: 42px; height: 42px; border-radius: 14px; background: var(--primary-soft); color: var(--primary-strong); font-weight: 800; display: inline-flex; align-items: center; justify-content: center; }
  .road-item h3 { font-size: 15px; margin-bottom: 6px; font-weight: 800; }
  .road-item p { font-size: 13px; color: var(--sub); line-height: 1.7; }

  .cta-card { background: var(--primary-soft); border-radius: 18px; padding: 20px; }
  .cta-card h2 { font-size: 22px; line-height: 1.35; letter-spacing: -.03em; font-weight: 800; }
  .cta-card p { margin-top: 10px; color: var(--sub); font-size: 14px; line-height: 1.72; }
  .cta-card .btn-ghost { background: #fff; }

  .faq details { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 16px; margin-bottom: 10px; }
  .faq summary { list-style: none; cursor: pointer; font-weight: 700; }
  .faq summary::-webkit-details-marker { display: none; }
  .faq p { margin-top: 10px; font-size: 13px; color: var(--sub); line-height: 1.72; }

  .tab-bar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 50; height: calc(72px + env(safe-area-inset-bottom)); padding-bottom: env(safe-area-inset-bottom); display: flex; justify-content: space-around; align-items: center; background: rgba(255,255,255,0.96); backdrop-filter: blur(12px); border-top: 1px solid var(--line); }
  .tab-item { min-width: 72px; color: var(--muted); text-align: center; font-size: 11px; font-weight: 700; padding: 6px 8px; border-radius: 12px; }
  .tab-item i { display: block; font-style: normal; font-size: 20px; margin-bottom: 4px; }
  .tab-item.active { color: var(--primary); }

  .modal { position: fixed; inset: 0; z-index: 1000; background: var(--bg); display: none; overflow-y: auto; padding: calc(24px + env(safe-area-inset-top)) 14px 24px; }
  .modal.show { display: block; }
  .modal-inner { width: min(100%, 700px); margin: 0 auto; }
  .modal-close { position: absolute; right: 22px; top: calc(18px + env(safe-area-inset-top)); width: 40px; height: 40px; border-radius: 50%; background: #fff; border: 1px solid var(--line); font-size: 20px; }
  .modal-title { font-size: 26px; line-height: 1.28; letter-spacing: -.03em; font-weight: 800; margin-top: 40px; }
  .modal-sub { margin-top: 10px; color: var(--sub); font-size: 14px; line-height: 1.72; }
  .modal-box { background: var(--card); border: 1px solid var(--line); border-radius: 18px; padding: 16px; margin-top: 16px; }
  .modal-box h3 { font-size: 16px; margin-bottom: 8px; font-weight: 800; }
  .modal-box p { font-size: 14px; line-height: 1.72; }
  .modal-actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 16px; }
  .result { margin-top: 14px; padding: 14px; border-radius: 14px; background: var(--primary-soft); color: var(--primary-strong); font-size: 14px; line-height: 1.72; }
  .honey { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden; }

  .footnote { padding: 28px 0 8px; color: var(--muted); font-size: 12px; line-height: 1.72; }

  @media (max-width: 430px) {
    .hero h1 { font-size: 26px; }
    .cta-card h2 { font-size: 20px; }
  }
</style>
```

- [ ] **Step 4: 인라인 색 지정 제거** — 학원 소개 문단 `style="margin-bottom:0; color:#dff8ec;"` → `style="margin-bottom:0; color:var(--text);"`. `.section-title`이 `.section-head` 밖에 있는 곳(학원 소개·운영 프로그램·로드맵·FAQ)은 그대로 둔다(아래 여백은 새 CSS가 처리).

- [ ] **Step 5: 상담 안내 문구(409줄) 교체**

```html
<p>학생 이름, 학교, 학년, 어머니 연락처만 남겨 주시면 원장님이 직접 전화드립니다.</p>
```

- [ ] **Step 6: 확인** — 다빈치스쿨 쪽 `.claude/launch.json`에 아래 설정을 추가하고(파일이 있으면 configurations에 항목만 추가) `preview_start {name: "beomdavinci"}`로 열어 스크린샷. 이 단계에서는 반 카드가 옛 스크립트로 그려지므로 색·글꼴만 확인.

```json
{
  "name": "beomdavinci",
  "runtimeExecutable": "python",
  "runtimeArgs": ["-X", "utf8", "-m", "http.server", "5510", "--directory", "C:\\Users\\beaut\\OneDrive\\바탕 화면\\beomdavinci-site"],
  "port": 5510
}
```
Expected: 밝은 민트 바탕, 어두운 초록 없음, 글꼴 Pretendard(`getComputedStyle(document.body).fontFamily`에 Pretendard 포함), 콘솔 에러 없음.

- [ ] **Step 7: Commit**

```bash
git add css/theme.css index.html
git commit -m "style: 민트 밝은 테마와 Pretendard 글꼴"
```

---

### Task 5: 공개 페이지를 Supabase에 연결

**Files:**
- Create: `js/public.js`
- Modify: `index.html` — 옛 `<script> … </script>` 블록(TOTAL·defaultClasses·관리자 데모·feedbackMap 포함) 전체를 `<script type="module" src="/js/public.js"></script>` 한 줄로 교체. 정적 HTML의 `onclick="openInquiry()"`·`onclick="closeModal()"`는 그대로(전역으로 내보냄).

**Interfaces:**
- Consumes: `js/config.js`, `js/logic.js`(`escapeHtml`, `seatsBadge`, `stepStateText`, `validateConsult`), RPC `list_public_classes`, `get_lesson_notes`, 표 `consult_requests` insert
- Produces: `window.openInquiry()`, `window.closeModal()`

- [ ] **Step 1: `js/public.js` 작성**

```js
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { escapeHtml, seatsBadge, stepStateText, validateConsult } from './logic.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const ACCESS_KEY = 'beomeo_davinci_parent_access';
const PHONE_LINK = 'tel:+821086910594';
const KAKAO_LINK = 'http://pf.kakao.com/_xfxhhZX/chat';

let classes = [];
let lastFocus = null;
let pending = null;

function readAccess() {
  try { return JSON.parse(localStorage.getItem(ACCESS_KEY)) || {}; } catch { return {}; }
}
function writeAccess(map) {
  try { localStorage.setItem(ACCESS_KEY, JSON.stringify(map)); } catch { /* 저장 막힌 브라우저 */ }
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
        <p class="guide-note">현재 진행 차시는 누구나 볼 수 있고, 차시별 상세 안내는 해당 반 학부모만 4자리 코드를 입력한 뒤 볼 수 있습니다.</p>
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

async function fetchNotes(classId, code) {
  const { data, error } = await sb.rpc('get_lesson_notes', { p_class_id: classId, p_code: code });
  if (error) throw error;
  return data; // null이면 코드 틀림
}

async function requestGuide(classId, step) {
  const access = readAccess();
  const saved = access[classId];
  if (saved) {
    try {
      const notes = await fetchNotes(classId, saved);
      if (notes) { openDotInfo(classId, step, notes); return; }
      delete access[classId];
      writeAccess(access);
    } catch (e) { console.error(e); }
  }
  pending = { classId, step };
  openParentCodePrompt(classId, step);
}

function openParentCodePrompt(classId, step) {
  const item = classes.find(c => c.id === classId);
  openModal(`
    <h2 id="modalTitle" class="modal-title">학부모 전용 차시 안내</h2>
    <p id="modalSub" class="modal-sub">${escapeHtml(item.title)} · ${step}차시 안내는 해당 반 학부모만 볼 수 있습니다. 학원에서 받은 4자리 숫자 코드를 입력해 주세요.</p>
    <div class="field">
      <label for="parentCodeInput">4자리 열람 코드</label>
      <input id="parentCodeInput" inputmode="numeric" maxlength="4" placeholder="숫자 4자리" autocomplete="off" />
      <div id="parentCodeError" class="error" hidden></div>
    </div>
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
  const code = (input.value || '').replace(/\D/g, '');
  const show = msg => { error.hidden = false; error.textContent = msg; };
  if (!/^\d{4}$/.test(code)) { show('숫자 4자리를 정확히 입력해 주세요.'); return; }
  try {
    const notes = await fetchNotes(pending.classId, code);
    if (!notes) { show('열람 코드가 올바르지 않습니다.'); return; }
    const access = readAccess();
    access[pending.classId] = code;
    writeAccess(access);
    const target = pending;
    pending = null;
    openDotInfo(target.classId, target.step, notes);
  } catch (e) {
    console.error(e);
    show('잠시 후 다시 시도해 주세요.');
  }
}

function openDotInfo(classId, step, notes) {
  const item = classes.find(c => c.id === classId);
  const cur = item.current_step;
  const stateText = cur === 0 ? '아직 개강 전입니다.'
    : cur === step ? '현재 이 차시를 진행 중입니다.'
    : cur > step ? '이미 진행을 마친 차시입니다.'
    : '아직 진행 전 차시입니다.';
  const note = String(notes?.[String(step)] ?? '').trim();
  const lessonText = note
    || (cur >= step && cur > 0 ? '아직 이 차시 수업 안내가 등록되지 않았습니다.' : '아직 진행 전 차시라 수업 안내가 등록되지 않았습니다.');
  openModal(`
    <h2 id="modalTitle" class="modal-title">${escapeHtml(item.title)}</h2>
    <p id="modalSub" class="modal-sub">${step}차시 안내</p>
    <div class="modal-box"><h3>${step}차시 진행 상태</h3><p>${stateText}</p></div>
    <div class="modal-box"><h3>수업 안내</h3><p>${escapeHtml(lessonText).replace(/\n/g, '<br>')}</p></div>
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
  result.innerHTML = `<strong>신청이 접수됐습니다.</strong><br>${escapeHtml(value.student_name)} 학생 상담을 위해 곧 전화드리겠습니다.`;
  form.reset();
}

function openModal(html, focusSelector) {
  lastFocus = document.activeElement;
  const modal = document.getElementById('modal');
  document.getElementById('modalInner').innerHTML = html;
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  setTimeout(() => { const t = focusSelector && document.querySelector(`#modalInner ${focusSelector}`); if (t) t.focus(); }, 20);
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

- [ ] **Step 2: 옛 스크립트 교체 확인**

Run: `grep -nE "defaultClasses|feedbackMap|DEFAULT_PARENT|1201|localStorage|<script" index.html`
Expected: `<script type="module" src="/js/public.js"></script>` 한 줄만

- [ ] **Step 3: 로직 테스트 다시**

Run: `node --test tests/`
Expected: PASS

- [ ] **Step 4: 미리보기 확인** (`preview_start {name: "beomdavinci"}` → 새로고침)
  - 반 카드 5개가 DB 순서대로, 차시 버튼 9개, 정원 비어 있어 남은 자리 배지 없음.
  - 1번 반 3차시 버튼 → 코드 창 → `0000` 입력 → "열람 코드가 올바르지 않습니다." → `1201` → 안내 창.
  - 상담 신청: 빈 칸 제출 → 네 칸 모두 빨간 안내. 정상 입력(학생 이름 `연결 테스트`) → "신청이 접수됐습니다." (이 1건은 Task 7에서 관리자 화면으로 확인 후 삭제)
  - 페이지 소스(`view-source`)·`js/*.js`에 `1201` 없음: `grep -rn "1201" index.html js/` → 결과 없음.
  - 콘솔 에러 없음(`read_console_messages`).

- [ ] **Step 5: Commit**

```bash
git add index.html js/public.js
git commit -m "feat: 공개 페이지 반 정보·학부모 코드·상담 신청을 Supabase로"
```

---

### Task 6: 관리자 페이지 — 로그인 + 반 관리

**Files:**
- Create: `admin.html`
- Create: `js/admin.js`

**Interfaces:**
- Consumes: `js/config.js`, `js/logic.js`(`escapeHtml`, `resizeTotal`, `buildKakaoNotice`, `randomParentCode`, `MAX_STEPS`), RPC `is_admin`, 표 `classes`(select/insert/update/delete), `css/theme.css`
- Produces: `js/admin.js` 안의 `renderConsultTab()` 자리(Task 7이 채움) — Task 6에서는 "상담 신청" 탭을 누르면 `renderConsultTab()`을 부르고, 이 함수는 Task 6에서 아래처럼 빈 목록 문구만 그린다:

```js
async function renderConsultTab() {
  document.getElementById('panel').innerHTML = '<p class="empty">상담 신청 탭은 다음 단계에서 열립니다.</p>';
}
```

- [ ] **Step 1: `admin.html` 작성**

```html
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <meta name="theme-color" content="#F2FAF6" />
  <title>관리자 | 범어다빈치스쿨</title>
  <link rel="stylesheet" href="/css/theme.css" />
  <style>
    body { padding: 0 0 40px; }
    .top { background: var(--primary-faint); border-bottom: 1px solid var(--line); padding: 16px 0; position: sticky; top: 0; z-index: 10; }
    .top-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
    .top h1 { font-size: 18px; font-weight: 800; }
    .tabs { display: flex; gap: 8px; margin-top: 12px; }
    .tab { padding: 10px 16px; border-radius: 999px; background: #fff; border: 1px solid var(--line); font-weight: 700; color: var(--sub); }
    .tab.active { background: var(--primary); border-color: var(--primary); color: #fff; }
    .tab .count { margin-left: 6px; background: var(--seat-bg); color: var(--seat-text); border-radius: 999px; padding: 1px 7px; font-size: 12px; }
    .toolbar { display: flex; justify-content: space-between; align-items: center; margin: 18px 0 12px; gap: 10px; }
    .toolbar h2 { font-size: 16px; font-weight: 800; }
    .list { display: grid; gap: 14px; }
    .class-card h3 { font-size: 17px; font-weight: 800; }
    .class-card .meta { font-size: 13px; color: var(--sub); margin-top: 2px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10px; }
    .grid3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 10px; }
    .box { margin-top: 16px; padding: 14px; border-radius: 14px; background: var(--primary-faint); }
    .box h4 { font-size: 14px; font-weight: 800; margin-bottom: 8px; }
    .steps { display: flex; gap: 6px; flex-wrap: wrap; }
    .step-btn { min-width: 40px; height: 40px; padding: 0 10px; border-radius: 999px; background: #fff; border: 1px solid var(--line); font-weight: 700; }
    .step-btn.active { background: var(--primary); color: #fff; border-color: var(--primary); }
    .total-row { display: flex; align-items: center; gap: 10px; margin-top: 12px; }
    .round { width: 40px; height: 40px; border-radius: 50%; background: #fff; border: 1px solid var(--line); font-size: 20px; font-weight: 700; }
    .total-row strong { min-width: 90px; text-align: center; }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
    .check { display: flex; align-items: center; gap: 8px; margin-top: 14px; font-size: 14px; font-weight: 700; }
    .check input { width: 20px; height: 20px; accent-color: var(--primary); }
    .empty { color: var(--sub); text-align: center; padding: 30px 0; }
    .toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); background: var(--text); color: #fff; padding: 12px 18px; border-radius: 12px; font-weight: 700; z-index: 100; }
    .login { max-width: 420px; margin: 60px auto 0; }
    .login h1 { font-size: 22px; font-weight: 800; margin-bottom: 4px; }
    .consult { display: grid; grid-template-columns: auto 1fr; gap: 12px; align-items: start; }
    .consult.done { opacity: .6; }
    .consult .name { font-weight: 800; font-size: 16px; }
    .consult .line { font-size: 14px; color: var(--sub); }
    .consult a { color: var(--primary-strong); font-weight: 700; }
    @media (max-width: 520px) { .grid2, .grid3 { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <div id="app"></div>
  <div id="toast" class="toast" hidden></div>
  <script type="module" src="/js/admin.js"></script>
</body>
</html>
```

- [ ] **Step 2: `js/admin.js` 작성**

```js
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { escapeHtml, resizeTotal, buildKakaoNotice, randomParentCode, MAX_STEPS } from './logic.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const app = document.getElementById('app');
let classes = [];
let tab = 'classes';
let newConsultCount = 0;

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, 2200);
}

function fail(error, msg = '저장하지 못했어요. 다시 시도해 주세요.') {
  console.error(error);
  toast(msg);
}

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

// ---------- 틀 ----------
function renderShell() {
  app.innerHTML = `
    <header class="top">
      <div class="wrap">
        <div class="top-row">
          <h1>범어다빈치스쿨 관리자</h1>
          <div style="display:flex;gap:8px">
            <a class="btn-ghost" href="/" target="_blank" rel="noopener">홈페이지 보기</a>
            <button class="btn-ghost" type="button" id="logoutBtn">로그아웃</button>
          </div>
        </div>
        <nav class="tabs">
          <button class="tab ${tab === 'classes' ? 'active' : ''}" type="button" data-tab="classes">반 관리</button>
          <button class="tab ${tab === 'consults' ? 'active' : ''}" type="button" data-tab="consults">상담 신청${newConsultCount ? `<span class="count">${newConsultCount}</span>` : ''}</button>
        </nav>
      </div>
    </header>
    <main class="wrap" id="panel"></main>`;
  document.getElementById('logoutBtn').addEventListener('click', async () => { await sb.auth.signOut(); renderLogin(); });
  app.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; renderShell(); }));
  if (tab === 'classes') renderClassesTab(); else renderConsultTab();
}

async function refreshConsultCount() {
  const { count } = await sb.from('consult_requests').select('id', { count: 'exact', head: true }).eq('contacted', false);
  newConsultCount = count || 0;
}

// ---------- 반 관리 ----------
async function renderClassesTab() {
  const panel = document.getElementById('panel');
  panel.innerHTML = '<p class="empty">불러오는 중…</p>';
  const { data, error } = await sb.from('classes').select('*').order('sort_order').order('id');
  if (error) { fail(error, '반 목록을 불러오지 못했어요.'); panel.innerHTML = '<p class="empty">반 목록을 불러오지 못했어요. 새로고침해 주세요.</p>'; return; }
  classes = data;
  panel.innerHTML = `
    <div class="toolbar"><h2>반 ${classes.length}개</h2><button class="btn" type="button" data-act="add">새 반 추가</button></div>
    <div class="list" id="classList">${classes.map(classCardHtml).join('') || '<p class="empty">아직 반이 없어요. 새 반을 추가해 주세요.</p>'}</div>`;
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
        <label for="note-${c.id}">${c.current_step > 0 ? `${c.current_step}차시 수업 안내 (학부모 코드로 열람)` : '개강 전에는 수업 안내를 쓸 수 없어요'}</label>
        <textarea id="note-${c.id}" ${c.current_step > 0 ? '' : 'disabled'}>${escapeHtml(note)}</textarea>
      </div>
      <div class="actions">
        <button class="btn" type="button" data-act="note" ${c.current_step > 0 ? '' : 'disabled'}>안내 저장</button>
        <button class="btn-ghost" type="button" data-act="kakao">카톡 안내 문구 복사</button>
      </div>
    </div>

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

function replaceCard(updated) {
  classes = classes.map(c => (c.id === updated.id ? updated : c));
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

function readForm(form) {
  const v = name => form.elements[name].value.trim();
  const num = (name, allowEmpty) => {
    const s = v(name);
    if (allowEmpty && s === '') return { ok: true, value: null };
    return /^\d+$/.test(s) ? { ok: true, value: Number(s) } : { ok: false };
  };
  const capacity = num('capacity', true);
  const enrolled = num('enrolled', false);
  const sort = /^-?\d+$/.test(v('sort_order')) ? Number(v('sort_order')) : NaN;
  const code = v('parent_code');
  if (!capacity.ok) return { error: '정원은 숫자로 쓰거나 비워 주세요.' };
  if (!enrolled.ok) return { error: '현재 인원은 숫자로 써 주세요.' };
  if (Number.isNaN(sort)) return { error: '보이는 순서는 숫자로 써 주세요.' };
  if (!/^\d{4}$/.test(code)) return { error: '학부모 코드는 숫자 4자리여야 해요.' };
  if (classes.some(c => c.parent_code === code && String(c.id) !== form.closest('.class-card').dataset.id)) {
    return { error: '다른 반과 같은 학부모 코드예요. 다른 숫자로 바꿔 주세요.' };
  }
  const curriculum = form.elements.curriculum.value.split('\n').map(s => s.trim()).filter(Boolean);
  return {
    patch: {
      day: v('day'), time: v('time'), type: v('type'), title: v('title'), subtitle: v('subtitle'),
      curriculum, capacity: capacity.value, enrolled: enrolled.value, parent_code: code,
      sort_order: sort, is_visible: form.elements.is_visible.checked
    }
  };
}

async function addClass() {
  const used = new Set(classes.map(c => c.parent_code));
  const minOrder = classes.length ? Math.min(...classes.map(c => c.sort_order)) : 1;
  const { error } = await sb.from('classes').insert({
    day: '요일', time: '시간', type: '탐구반', title: '새 반 제목', subtitle: '반 소개를 입력해 주세요.',
    curriculum: [], total_steps: 9, current_step: 0, capacity: null, enrolled: 0,
    is_visible: false, sort_order: minOrder - 1, parent_code: randomParentCode(used)
  });
  if (error) { fail(error, '반을 추가하지 못했어요.'); return; }
  toast('새 반을 맨 위에 추가했어요. 내용을 채우고 "홈페이지에 보이기"를 켜 주세요.');
  renderClassesTab();
}

async function deleteClass(c) {
  if (!confirm(`"${c.title}" 반을 삭제할까요? 차시 안내도 함께 지워지고 되돌릴 수 없어요.\n잠시 내리기만 하려면 "홈페이지에 보이기"를 끄세요.`)) return;
  const { error } = await sb.from('classes').delete().eq('id', c.id);
  if (error) { fail(error, '삭제하지 못했어요.'); return; }
  toast('삭제했어요');
  renderClassesTab();
}

async function copyKakao(c) {
  const text = buildKakaoNotice(c, c.lesson_notes?.[String(c.current_step)] ?? '');
  try {
    await navigator.clipboard.writeText(text);
    toast('카톡 안내 문구를 복사했어요');
  } catch {
    window.prompt('아래 문구를 복사해 주세요.', text);
  }
}

app.addEventListener('click', async e => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'add') { addClass(); return; }
  const card = btn.closest('.class-card');
  if (!card) return;
  const c = classes.find(x => String(x.id) === card.dataset.id);
  if (!c) return;
  if (act === 'step') {
    await updateClass(c.id, { current_step: Number(btn.dataset.step) }, '진도를 바꿨어요');
  } else if (act === 'total') {
    const next = resizeTotal(c.current_step, c.total_steps, Number(btn.dataset.delta));
    if (next.total === c.total_steps) { toast(`전체 차시는 1~${MAX_STEPS} 사이예요`); return; }
    await updateClass(c.id, { total_steps: next.total, current_step: next.current }, `전체 ${next.total}차시로 바꿨어요`);
  } else if (act === 'note') {
    const text = document.getElementById(`note-${c.id}`).value;
    await updateClass(c.id, { lesson_notes: { ...(c.lesson_notes || {}), [String(c.current_step)]: text } }, '수업 안내를 저장했어요');
  } else if (act === 'kakao') {
    copyKakao(c);
  } else if (act === 'delete') {
    deleteClass(c);
  }
});

app.addEventListener('submit', async e => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  const card = form.closest('.class-card');
  const { patch, error } = readForm(form);
  const errEl = form.querySelector('[data-form-error]');
  if (error) { errEl.hidden = false; errEl.textContent = error; return; }
  errEl.hidden = true;
  await updateClass(Number(card.dataset.id), patch, '반 정보를 저장했어요');
});

// ---------- 상담 신청 (Task 7에서 채움) ----------
async function renderConsultTab() {
  document.getElementById('panel').innerHTML = '<p class="empty">상담 신청 탭은 다음 단계에서 열립니다.</p>';
}

sb.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') renderLogin(); });
boot();
```

- [ ] **Step 3: 로직 테스트**

Run: `node --test tests/`
Expected: PASS

- [ ] **Step 4: 미리보기 확인** (`http://localhost:5510/admin.html` — 로컬 python 서버는 cleanUrls가 없으므로 `.html` 붙임)
  - 로그인 안 한 상태: 로그인 화면만. 틀린 비밀번호 → "이메일 또는 비밀번호가 맞지 않아요."
  - **[원장님]** 관리자 이메일·비밀번호로 직접 로그인(Claude는 비밀번호를 입력하지 않는다).
  - 반 5개가 보임. 1번 반 진도 4 누르기 → 다른 탭의 공개 페이지 새로고침하면 4/9차시.
  - 전체 차시 −를 9→3까지 → 현재 차시가 3으로 내려감. +로 9까지 → 예전에 쓴 4차시 안내가 그대로 있음(4 눌러 확인).
  - 정원 8, 현재 인원 6 저장 → 공개 페이지 "2자리 남음". 인원 8 → "마감". 정원 비우기 → 배지 없음.
  - 학부모 코드를 다른 반과 같게 → 오류 문구, 저장 안 됨.
  - 새 반 추가 → 맨 위에 숨김 상태로 생김 → 공개 페이지에 안 보임 → 삭제.
  - 카톡 안내 문구 복사 → 토스트.
  - 콘솔 에러 없음.

- [ ] **Step 5: Commit**

```bash
git add admin.html js/admin.js
git commit -m "feat(admin): 관리자 로그인과 반 관리(진도·전체 차시·정원·코드·안내)"
```

---

### Task 7: 관리자 페이지 — 상담 신청 탭

**Files:**
- Modify: `js/admin.js` — `renderConsultTab()` 자리 교체 + 클릭 처리 추가

**Interfaces:**
- Consumes: 표 `consult_requests`(select/update/delete), Task 6의 `toast`, `fail`, `refreshConsultCount`, `renderShell`, 전역 `tab`

- [ ] **Step 1: `js/admin.js`의 Task 6 `renderConsultTab` 함수를 아래로 교체**

```js
// ---------- 상담 신청 ----------
function formatPhone(p) {
  return p.length === 11 ? `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}` : `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}`;
}

async function renderConsultTab() {
  const panel = document.getElementById('panel');
  panel.innerHTML = '<p class="empty">불러오는 중…</p>';
  const { data, error } = await sb.from('consult_requests').select('*')
    .order('contacted', { ascending: true }).order('created_at', { ascending: false }).limit(300);
  if (error) { fail(error, '상담 신청을 불러오지 못했어요.'); panel.innerHTML = '<p class="empty">상담 신청을 불러오지 못했어요. 새로고침해 주세요.</p>'; return; }
  const waiting = data.filter(r => !r.contacted).length;
  panel.innerHTML = `
    <div class="toolbar"><h2>연락 기다리는 신청 ${waiting}건</h2></div>
    <div class="list">${data.map(r => `
      <div class="card consult ${r.contacted ? 'done' : ''}" data-consult="${r.id}">
        <label class="check" style="margin:0"><input type="checkbox" data-act-consult="toggle" ${r.contacted ? 'checked' : ''} aria-label="연락 완료" /></label>
        <div>
          <div class="name">${escapeHtml(r.student_name)} <span class="line">· ${escapeHtml(r.school)} ${escapeHtml(r.grade)}</span></div>
          <div class="line">어머니 <a href="tel:${escapeHtml(r.mother_phone)}">${escapeHtml(formatPhone(r.mother_phone))}</a></div>
          <div class="line">신청 ${new Date(r.created_at).toLocaleString('ko-KR')}${r.contacted_at ? ` · 연락 완료 ${new Date(r.contacted_at).toLocaleString('ko-KR')}` : ''}</div>
          <div class="actions"><button class="btn-danger" type="button" data-act-consult="delete">삭제</button></div>
        </div>
      </div>`).join('') || '<p class="empty">아직 상담 신청이 없어요.</p>'}</div>`;
}

app.addEventListener('change', async e => {
  const box = e.target.closest('[data-act-consult="toggle"]');
  if (!box) return;
  const id = Number(box.closest('[data-consult]').dataset.consult);
  const contacted = box.checked;
  const { error } = await sb.from('consult_requests')
    .update({ contacted, contacted_at: contacted ? new Date().toISOString() : null }).eq('id', id);
  if (error) { box.checked = !contacted; fail(error); return; }
  toast(contacted ? '연락 완료로 표시했어요' : '연락 대기로 되돌렸어요');
  await refreshConsultCount();
  renderShell();
});

app.addEventListener('click', async e => {
  const btn = e.target.closest('[data-act-consult="delete"]');
  if (!btn) return;
  if (!confirm('이 상담 신청을 삭제할까요? 되돌릴 수 없어요.')) return;
  const id = Number(btn.closest('[data-consult]').dataset.consult);
  const { error } = await sb.from('consult_requests').delete().eq('id', id);
  if (error) { fail(error, '삭제하지 못했어요.'); return; }
  toast('삭제했어요');
  await refreshConsultCount();
  renderShell();
});
```

- [ ] **Step 2: 미리보기 확인**
  - 상담 신청 탭 숫자 배지 = 연락 대기 건수.
  - Task 5에서 넣은 "연결 테스트" 신청이 보임, 번호는 010-xxxx-xxxx 형식, 전화 링크.
  - 체크 → 아래로 내려가고 흐려짐, 배지 숫자 줄어듦. 체크 해제 → 되돌아옴.
  - "연결 테스트" 삭제.
  - 콘솔 에러 없음.

- [ ] **Step 3: Commit**

```bash
git add js/admin.js
git commit -m "feat(admin): 상담 신청 목록·연락 완료·삭제"
```

---

### Task 8: Vercel 미리보기 → 원장님 확인 → 실제 반영

**Files:** 없음(배포)

- [ ] **Step 1: Vercel 연결 확인** — 원장님께 Vercel 대시보드에서 이 사이트 프로젝트 → Settings → Git에 `beautyhyon02-boop/beomdavinci-site`가 연결돼 있는지 확인 요청. 연결 안 돼 있으면(파일을 직접 올리는 방식) 이 단계에서 연결 방법을 따로 정한다.
- [ ] **Step 2: [원장님 승인 후] 작업 가지 올리기**

```bash
git push -u origin stage1-admin
```
Expected: Vercel이 미리보기 주소(`beomdavinci-site-git-stage1-admin-….vercel.app`)를 만든다.

- [ ] **Step 3: [원장님] Supabase Authentication → URL Configuration의 Site URL을 `https://davinci-school.app`로** (이메일 로그인만 쓰므로 필수는 아니지만 비밀번호 재설정 메일용).
- [ ] **Step 4: 미리보기 주소에서 Task 5·6·7 확인 항목을 다시 확인** — 특히 `/admin`(확장자 없이) 열림, 휴대폰 크기(`resize_window mobile`)에서 공개 페이지와 관리자 화면 둘 다 가로 스크롤 없음.
- [ ] **Step 5: [원장님 확인 후] main에 합치고 올리기**

```bash
git checkout main
git merge --no-ff stage1-admin -m "1단계: 반·진도·정원 관리, 상담 신청, 민트 디자인"
git push origin main
```
- [ ] **Step 6: https://davinci-school.app 과 /admin 실제 주소에서 한 번 더 확인.**

---

## 자기 점검 (작성자)

- 설계서 항목 대응: 반 관리·진도·전체 차시 규칙(Task 2 트리거, Task 1 `resizeTotal`, Task 6), 정원 배지(Task 1·5·6), 코드 비공개(Task 2 RPC, Task 3 테스트, Task 5 grep), 상담 4칸·스팸(Task 1·2·5), 상담 탭(Task 7), 원장 단일 계정·가입 끔(Task 3), 민트·Pretendard(Task 4), 카톡 문구 유지(Task 1·6), 브랜치→미리보기→main(Task 8), 첫 데이터(Task 2).
- 설계서와 달라진 점(설계서도 함께 고침): 공개 목록을 view 대신 보안 함수 `list_public_classes()`로(대시보드 보안 경고 방지). 정원은 비워 둘 수 있음(비면 배지 없음). 옛 화면의 "피드백 예시" 칸은 코드에 박힌 예시 문장이라 뺌.
