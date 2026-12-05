# 2단계: 원생 명단 · 공지 번호 · 수업료 · 수업 날짜와 달력 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 관리자 화면에 원생 명단·수업료 입금 확인·#1~#4 공지 번호·수업 날짜 달력을 더하고, 홈페이지에 수업 날짜를 보인다.

**Architecture:** 정적 HTML + 바닐라 ES 모듈(Vercel), 데이터는 Supabase(RLS `is_admin()`). 계산은 `js/logic.js` 순수 함수(노드 시험), 여러 표를 한 번에 바꾸는 일은 Postgres 함수(`record_notice`, `cancel_fee_round`)로 한다. 새 탭은 파일 하나씩(`admin-roster.js`, `admin-calendar.js`), 날짜 계산 공용은 `admin-schedule.js`.

**Tech Stack:** HTML/CSS/vanilla JS(ES modules), supabase-js 2.49.4 (esm CDN), Supabase Postgres, Node `node --test`, 데이터베이스 시험은 PGlite(`@electric-sql/pglite@0.2.17`, 저장소에 넣지 않고 임시 설치).

**Spec:** `docs/superpowers/specs/2026-12-05-stage2-roster-design.md`

## Global Constraints

- 저장소는 **공개**다. 학생 이름·연락처·현금영수증 번호·계좌번호·실제 금액을 코드·시드·시험·문서에 넣지 않는다(시험 자료는 "학생A", 10000 같은 가짜 값).
- 새 표는 모두 RLS를 켜고 `is_admin()`만 읽기·쓰기, `anon`에게서 모든 권한을 거둔다. 공개로 나가는 것은 `list_public_classes()`(기존)와 `list_public_schedule()`(새로, 날짜만)뿐이다.
- 마이그레이션은 원장이 자기 터미널에서 `npx supabase@2.104.0 db push`로 적용한다. 비밀번호·DB 암호는 원장이 넣는다. service_role 키는 읽지도 쓰지도 않는다.
- `main`에 올리면 곧바로 실제 사이트에 배포된다. 이 작업은 가지 `stage2-roster`에서 하고, **원장이 0008·0009를 적용한 뒤에만** `main`에 합쳐 올린다(새 화면은 새 표가 없으면 깨진다).
- 화면 문구는 존댓말 "~요" 체, 글씨는 지금처럼 진하고 굵게. 태블릿 기준: 마우스 올림으로만 주는 정보 금지. 휴대폰 너비(375px)에서 가로 넘침 금지.
- 날짜는 `'YYYY-MM-DD'` 문자열로 다루고, "오늘"은 한국 시간(`todayKST()`)으로 정한다.
- 공지 번호는 #1→#2→#3→#4→#1. 수업료는 선불이고 회차 단위(4번). 학생 한 명은 반 하나.
- 커밋 메시지 끝: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- 시험: `node --test tests/logic.test.js` 전부 통과, 데이터베이스는 `node tests/db/check.mjs` 전부 통과.

## File Structure

| 파일 | 할 일 |
|---|---|
| `js/logic.js` (고침) | 순수 함수: 공지 번호, 첫 수업료, 가리기, 학생 검사, 날짜 계산, 휴강 알림 달 |
| `tests/logic.test.js` (고침) | 위 함수 시험 |
| `supabase/migrations/20261205000008_roster.sql` (새로) | 명단·수업료 표, 반·공지 칸, `record_notice`, `cancel_fee_round`, 인원 자동 계산 |
| `supabase/migrations/20261205000009_schedule.sql` (새로) | 시작일, 공휴일·반 날짜·휴강 확인 표, 공휴일 자료, `list_public_schedule` |
| `tests/db/check.mjs` (새로) | PGlite로 0001~0009를 돌리고 함수 동작을 확인 |
| `js/admin-schedule.js` (새로) | 날짜 자료 불러오기, 반별 일정 계산(관리자 쪽 공용) |
| `js/admin.js` (고침) | 탭 추가, 반 관리 칸(수업료·공지 번호·시작일·명단으로 세기), 수업일 버튼 줄, 차시 날짜, 상담 → 명단에 넣기 |
| `js/admin-library.js` (고침) | 수업료 공지 문구와 그 밖의 안내문을 나눠 보이기 |
| `js/admin-compose.js` (고침) | 공지 번호·수업료 칸·`record_notice`·다시 보낸 공지·회차 취소·날짜 자동 |
| `js/admin-roster.js` (새로) | [원생 명단] 탭 |
| `js/admin-calendar.js` (새로) | [달력] 탭 |
| `admin.html` (고침) | 새 탭용 CSS |
| `js/public.js`, `index.html` (고침) | 홈페이지 날짜·다음 수업·휴강 표시 |

탭 순서(최종): `반 관리 · 달력 · 원생 명단 · 공지 만들기 · 공지 저장소 · 상담 신청`.

---

### Task 0: 작업 가지

- [ ] **Step 1:** `beomdavinci-site`에서 `git switch -c stage2-roster` (main 최신에서). 이후 모든 커밋은 이 가지에.

---

### Task 1: 순수 함수와 시험 (`js/logic.js`)

**Files:** Modify `js/logic.js`, `tests/logic.test.js`

**Interfaces — Produces (뒤 과제가 그대로 쓴다):**
- `nextNoticeNo(last: number) → 1..4`
- `feeAutoChecked(noticeNo: number) → boolean`
- `firstCharge({ noticeNo, fee, roundReady }) → { lessons: 1..4, amount: number|null, joinRound: boolean }`
- `maskPhone(p) → string`, `maskReceipt(v) → string`
- `validateStudent(input) → { value, errors }` (value: `{ name, school, grade, mother_phone, cash_receipt_no, class_id, fee_override, joined_on, memo }`)
- `todayKST(now?: Date) → 'YYYY-MM-DD'`, `addDays(iso, n) → iso`, `weekdayKo(iso) → '토'`, `mdKo(iso) → '12월 5일'`
- `lessonSchedule({ startDate, totalSteps, holidays, offs, extras, ons }) → { lessons: [{step, date, extra?}], breaks: [{date, reason}] }` — `holidays`는 `{ 'YYYY-MM-DD': '이름' }`
- `dueLesson(lessons, currentStep, today) → {step, date}|null`
- `monthsNeedingBreak({ lessonDates, offDates, checked, today, ahead }) → ['YYYY-MM', ...]`

- [ ] **Step 1: 시험을 먼저 쓴다** — `tests/logic.test.js` 끝에 붙인다.

```js
test('nextNoticeNo·feeAutoChecked: #1~#4 반복, #4만 자동 체크', async () => {
  const { nextNoticeNo, feeAutoChecked } = await import('../js/logic.js');
  assert.deepEqual([0, 1, 2, 3, 4].map(nextNoticeNo), [1, 2, 3, 4, 1]);
  assert.equal(nextNoticeNo(undefined), 1);
  assert.deepEqual([1, 2, 3, 4].map(feeAutoChecked), [false, false, false, true]);
});

test('firstCharge: 남은 횟수만큼, #4 뒤 회차가 있으면 그 회차에 4번 치', async () => {
  const { firstCharge } = await import('../js/logic.js');
  assert.deepEqual(firstCharge({ noticeNo: 2, fee: 10000, roundReady: false }), { lessons: 2, amount: 5000, joinRound: false });
  assert.deepEqual(firstCharge({ noticeNo: 1, fee: 10000, roundReady: false }), { lessons: 3, amount: 7500, joinRound: false });
  assert.deepEqual(firstCharge({ noticeNo: 3, fee: 10010, roundReady: false }), { lessons: 1, amount: 2500, joinRound: false });
  assert.deepEqual(firstCharge({ noticeNo: 0, fee: 10000, roundReady: false }), { lessons: 4, amount: 10000, joinRound: false });
  assert.deepEqual(firstCharge({ noticeNo: 4, fee: 10000, roundReady: true }), { lessons: 4, amount: 10000, joinRound: true });
  assert.deepEqual(firstCharge({ noticeNo: 4, fee: 10000, roundReady: false }), { lessons: 4, amount: 10000, joinRound: false });
  assert.deepEqual(firstCharge({ noticeNo: 2, fee: null, roundReady: false }), { lessons: 2, amount: null, joinRound: false });
});

test('maskPhone·maskReceipt: 가운데·앞자리를 가린다', async () => {
  const { maskPhone, maskReceipt } = await import('../js/logic.js');
  assert.equal(maskPhone('01012345678'), '010-****-5678');
  assert.equal(maskPhone('0101235678'), '010-****-5678');
  assert.equal(maskPhone(''), '');
  assert.equal(maskReceipt('01012345678'), '*******5678');
  assert.equal(maskReceipt('123'), '****');
  assert.equal(maskReceipt(null), '');
});

test('validateStudent: 이름 필수, 연락처·영수증 번호·금액·날짜 꼴', async () => {
  const { validateStudent } = await import('../js/logic.js');
  const ok = validateStudent({ name: ' 학생A ', school: '가학교', grade: '5학년', mother_phone: '010-1234-5678', cash_receipt_no: '010 1234 5678', class_id: '3', fee_override: '', joined_on: '2026-12-05', memo: '' });
  assert.deepEqual(ok.errors, {});
  assert.deepEqual(ok.value, { name: '학생A', school: '가학교', grade: '5학년', mother_phone: '01012345678', cash_receipt_no: '01012345678', class_id: 3, fee_override: null, joined_on: '2026-12-05', memo: '' });
  const bad = validateStudent({ name: '', mother_phone: '02-123', cash_receipt_no: '12', fee_override: '-1', joined_on: '2026/12/05', class_id: '' });
  assert.deepEqual(Object.keys(bad.errors).sort(), ['cash_receipt_no', 'fee_override', 'joined_on', 'mother_phone', 'name']);
  assert.equal(validateStudent({ name: '학생B', fee_override: '0' }).value.fee_override, 0);
  assert.equal(validateStudent({ name: '학생B' }).value.joined_on, null);
});

test('날짜 도우미: 한국 시간 오늘, 날짜 더하기, 요일, 월일', async () => {
  const { todayKST, addDays, weekdayKo, mdKo } = await import('../js/logic.js');
  assert.equal(todayKST(new Date('2026-12-05T16:30:00Z')), '2026-12-06');
  assert.equal(todayKST(new Date('2026-12-05T14:59:00Z')), '2026-12-05');
  assert.equal(addDays('2026-12-29', 7), '2027-01-05');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(weekdayKo('2026-12-05'), '토');
  assert.equal(mdKo('2026-01-09'), '1월 9일');
});

test('lessonSchedule: 주 1회, 공휴일·휴강 건너뛰기, 보강, 공휴일 수업함', async () => {
  const { lessonSchedule } = await import('../js/logic.js');
  const base = { startDate: '2026-12-05', totalSteps: 4, holidays: { '2026-12-26': '테스트공휴일' } };
  const a = lessonSchedule({ ...base, offs: ['2026-12-12'] });
  assert.deepEqual(a.lessons.map(l => l.date), ['2026-12-05', '2026-12-19', '2027-01-02', '2027-01-09']);
  assert.deepEqual(a.breaks, [{ date: '2026-12-12', reason: '휴강' }, { date: '2026-12-26', reason: '테스트공휴일 휴강' }]);
  const b = lessonSchedule({ ...base, ons: ['2026-12-26'], extras: ['2026-12-08'] });
  assert.deepEqual(b.lessons.map(l => [l.step, l.date, !!l.extra]), [[1, '2026-12-05', false], [2, '2026-12-08', true], [3, '2026-12-12', false], [4, '2026-12-19', false]]);
  assert.deepEqual(lessonSchedule({ ...base, startDate: null }), { lessons: [], breaks: [] });
  const c = lessonSchedule({ startDate: '2026-12-05', totalSteps: 3, offs: Array.from({ length: 300 }, (_, i) => { const d = new Date(Date.UTC(2026, 11, 5 + 7 * i)); return d.toISOString().slice(0, 10); }) });
  assert.equal(c.lessons.length, 0);
  assert.equal(c.breaks.length, 200);
});

test('dueLesson·monthsNeedingBreak', async () => {
  const { dueLesson, monthsNeedingBreak } = await import('../js/logic.js');
  const lessons = [{ step: 1, date: '2026-12-05' }, { step: 2, date: '2026-12-12' }, { step: 3, date: '2026-12-19' }];
  assert.deepEqual(dueLesson(lessons, 1, '2026-12-12'), { step: 2, date: '2026-12-12' });
  assert.equal(dueLesson(lessons, 2, '2026-12-12'), null);
  assert.deepEqual(dueLesson(lessons, 0, '2026-12-30'), { step: 1, date: '2026-12-05' });
  assert.deepEqual(monthsNeedingBreak({
    lessonDates: ['2026-12-05', '2027-01-09', '2027-02-06', '2027-03-06', '2027-04-03'],
    offDates: ['2027-01-16'], checked: new Set(['2027-02']), today: '2026-12-20', ahead: 3
  }), ['2026-12', '2027-03']);
});
```

- [ ] **Step 2: 실패 확인** — `node --test tests/logic.test.js` → 새 시험들이 "is not a function"으로 실패.

- [ ] **Step 3: 구현** — `js/logic.js`의 `export function koreanDate` 바로 위에 넣는다.

```js
// ---------- 2단계: 공지 번호·수업료 ----------
export function nextNoticeNo(last) {
  const n = Number(last) || 0;
  return n >= 1 && n <= 3 ? n + 1 : 1;
}

export function feeAutoChecked(noticeNo) {
  return Number(noticeNo) === 4;
}

// 새 학생 첫 수업료: 반의 마지막 공지 번호가 #4이고 다음 회차 수업료가 이미 있으면 그 회차에 4번 치,
// 아니면 남은 횟수(#1→3, #2→2, #3→1, 없음·#4→4) × 4번 수업료 ÷ 4 (10원 단위 반올림)
export function firstCharge({ noticeNo, fee, roundReady }) {
  const no = Number(noticeNo) || 0;
  const lessons = no >= 1 && no <= 3 ? 4 - no : 4;
  const amount = fee === null || fee === undefined || fee === '' ? null : Math.round((Number(fee) * lessons) / 4 / 10) * 10;
  return { lessons, amount, joinRound: no === 4 && !!roundReady };
}

export function maskPhone(p) {
  const d = normalizePhone(p);
  if (!d) return '';
  const parts = formatPhone(d).split('-');
  return `${parts[0]}-****-${parts[2]}`;
}

export function maskReceipt(v) {
  const d = normalizePhone(v);
  if (!d) return '';
  return d.length <= 4 ? '****' : `${'*'.repeat(d.length - 4)}${d.slice(-4)}`;
}

const STUDENT_LIMITS = { name: 30, school: 40, grade: 20, memo: 500 };
export function validateStudent(input) {
  const s = k => String(input[k] ?? '').trim();
  const feeStr = s('fee_override');
  const value = {
    name: s('name'), school: s('school'), grade: s('grade'),
    mother_phone: normalizePhone(input.mother_phone), cash_receipt_no: normalizePhone(input.cash_receipt_no),
    class_id: /^\d+$/.test(s('class_id')) ? Number(s('class_id')) : null,
    fee_override: feeStr === '' ? null : Number(feeStr),
    joined_on: s('joined_on') || null, memo: s('memo')
  };
  const errors = {};
  if (!value.name) errors.name = '학생 이름을 입력해 주세요.';
  for (const k of Object.keys(STUDENT_LIMITS)) {
    if (value[k].length > STUDENT_LIMITS[k]) errors[k] = `${STUDENT_LIMITS[k]}자 이내로 입력해 주세요.`;
  }
  if (value.mother_phone && !/^01\d{8,9}$/.test(value.mother_phone)) errors.mother_phone = '휴대폰 번호를 정확히 입력해 주세요.';
  if (value.cash_receipt_no && !/^\d{8,20}$/.test(value.cash_receipt_no)) errors.cash_receipt_no = '숫자 8~20자리로 입력해 주세요.';
  if (feeStr !== '' && (!/^\d+$/.test(feeStr) || value.fee_override > 10000000)) errors.fee_override = '0 이상의 숫자로 쓰거나 비워 주세요.';
  if (value.joined_on && !/^\d{4}-\d{2}-\d{2}$/.test(value.joined_on)) errors.joined_on = '날짜를 골라 주세요.';
  return { value, errors };
}

// ---------- 2단계: 날짜 ----------
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
export function todayKST(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
export function addDays(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function weekdayKo(iso) {
  return WEEKDAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()];
}
export function mdKo(iso) {
  return `${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`;
}

// 시작일부터 7일씩: 휴강일·공휴일(수업함으로 바꾼 날 제외)은 쉬는 주, 보강일은 날짜순으로 끼워 차시를 쓴다
export function lessonSchedule({ startDate, totalSteps, holidays = {}, offs = [], extras = [], ons = [] }) {
  const lessons = [];
  const breaks = [];
  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return { lessons, breaks };
  const off = new Set(offs);
  const on = new Set(ons);
  const extra = [...new Set(extras)].filter(d => d >= startDate).sort();
  let cand = startDate;
  let ei = 0;
  for (let week = 0; week < 200 && lessons.length < totalSteps; week++) {
    while (ei < extra.length && extra[ei] < cand && lessons.length < totalSteps) {
      lessons.push({ step: lessons.length + 1, date: extra[ei++], extra: true });
    }
    if (lessons.length >= totalSteps) break;
    if (extra[ei] === cand) ei++; // 정규 수업일과 같은 날의 보강은 따로 세지 않는다
    const hol = holidays[cand];
    if (off.has(cand)) breaks.push({ date: cand, reason: '휴강' });
    else if (hol && !on.has(cand)) breaks.push({ date: cand, reason: `${hol} 휴강` });
    else lessons.push({ step: lessons.length + 1, date: cand });
    cand = addDays(cand, 7);
  }
  return { lessons, breaks };
}

// 날짜가 오늘 이하인데 진도가 아직 닿지 않은 가장 이른 차시
export function dueLesson(lessons, currentStep, today) {
  return lessons.find(l => l.step > currentStep && l.date <= today) || null;
}

// 수업이 있는 달 중 원장이 정한 휴강이 없고 [휴강 없음]도 누르지 않은 달 (이번 달부터 ahead 달 뒤까지)
export function monthsNeedingBreak({ lessonDates, offDates, checked, today, ahead = 3 }) {
  const first = today.slice(0, 7);
  const [y, m] = first.split('-').map(Number);
  const lastD = new Date(Date.UTC(y, m - 1 + ahead, 1));
  const last = lastD.toISOString().slice(0, 7);
  const offMonths = new Set(offDates.map(d => d.slice(0, 7)));
  const months = new Set(lessonDates.map(d => d.slice(0, 7)).filter(mo => mo >= first && mo <= last));
  return [...months].filter(mo => !offMonths.has(mo) && !checked.has(mo)).sort();
}
```

- [ ] **Step 4: 통과 확인** — `node --test tests/logic.test.js` → 전부 PASS (기존 16 + 새 7).
- [ ] **Step 5: 커밋** — `git add js/logic.js tests/logic.test.js && git commit -m "feat(logic): 2단계 순수 함수 — 공지 번호, 첫 수업료, 가리기, 학생 검사, 수업 날짜 계산"`

---

### Task 2: 데이터베이스 시험 틀과 명단·수업료 마이그레이션 0008

**Files:** Create `tests/db/check.mjs`, `supabase/migrations/20261205000008_roster.sql`

**Interfaces — Produces:**
- 표 `students`, `fee_rounds`, `fee_charges`; `classes`의 `fee_amount, fee_block_id, notice_no, cycle_no, count_from_roster`; `sent_notices`의 `notice_no, with_fee`
- `rpc('record_notice', { p_class_id, p_book_step, p_notice_no, p_body, p_with_fee, p_resend })` → `{ sent_id, round_id, charges, notice_no, cycle_no }`
- `rpc('cancel_fee_round', { p_round_id })` → 입금된 칸이 있으면 오류 메시지 `'paid'`

**설계서와 다르게 정하는 것 (Ruling):** 수업료 회차 번호는 **공지 번호가 #4이면 `cycle_no + 1`(다음 회차, 선불), #1~#3에서 수업료를 직접 체크하면 `cycle_no`(지금 회차, 미납 독촉)**로 한다. 설계서 4.7의 "`cycle_no + 1`"을 이렇게 고친다(Step 6). 이유: #1~#3에서 수업료를 켜는 것은 이번 회차 독촉이 자연스럽고, 다음 회차 칸을 미리 만들면 틀린 미납이 생긴다.

- [ ] **Step 1: 시험 틀** — `tests/db/check.mjs`

```js
// 실행: npm i --no-save --prefix tests/db @electric-sql/pglite@0.2.17 && node tests/db/check.mjs
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const { PGlite } = createRequire(join(here, 'package.json'))('@electric-sql/pglite');
const db = new PGlite();
const q = async (sql, params) => (await db.query(sql, params)).rows;
const ADMIN = '00000000-0000-0000-0000-000000000001';

await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
`);
const migDir = join(here, '..', '..', 'supabase', 'migrations');
for (const f of readdirSync(migDir).filter(f => f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync(join(migDir, f), 'utf8'));
}
await db.exec(`insert into auth.users values ('${ADMIN}'); insert into public.admins (user_id) values ('${ADMIN}'); set test.uid = '${ADMIN}';`);

const checks = [];
const check = (name, fn) => checks.push([name, fn]);
// ---- 과제별 확인을 아래에 더한다 ----
// (CHECKS)

let failed = 0;
for (const [name, fn] of checks) {
  try { await fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message); }
}
console.log(`${checks.length - failed}/${checks.length} 통과`);
process.exit(failed ? 1 : 0);
```

`tests/db/.gitignore`에 `node_modules/`, `package*.json` 두 줄. (`npm i --prefix tests/db`가 만드는 파일을 저장소에 넣지 않는다. `createRequire`가 `tests/db/package.json`을 기준으로 찾으므로 설치 뒤 생긴 그 파일을 쓴다.)

- [ ] **Step 2: 확인 쓰기** — `// (CHECKS)` 자리에 넣는다.

```js
check('0008: record_notice — 번호·회차·수업료 칸, 다시 보내기, 중복 없음', async () => {
  const [{ id: cls }] = await q(`insert into public.classes (day, title, parent_code, fee_amount) values ('토','시험반','0001',10000) returning id`);
  const [{ id: s1 }] = await q(`insert into public.students (name, class_id) values ('학생A', $1) returning id`, [cls]);
  await q(`insert into public.students (name, class_id, fee_override) values ('학생B', $1, 0)`, [cls]);
  await q(`insert into public.students (name, class_id, status, left_on) values ('학생C', $1, 'left', current_date)`, [cls]);
  const rec = async (no, fee, resend = false) => (await q(`select public.record_notice($1, 1, $2, '본문', $3, $4) r`, [cls, no, fee, resend]))[0].r;
  let r = await rec(1, false);
  assert.equal(r.cycle_no, 1); assert.equal(r.charges, 0);
  await rec(2, false); await rec(3, false);
  r = await rec(4, true);
  assert.equal(r.charges, 2); // 퇴원생 빼고 2명
  const rows = await q(`select s.name, c.amount, c.lessons, fr.seq from public.fee_charges c join public.students s on s.id = c.student_id join public.fee_rounds fr on fr.id = c.round_id order by s.name`);
  assert.deepEqual(rows, [{ name: '학생A', amount: 10000, lessons: 4, seq: 2 }, { name: '학생B', amount: 0, lessons: 4, seq: 2 }]);
  r = await rec(4, true, true); // 같은 공지 다시
  assert.equal(r.charges, 0); assert.equal(r.notice_no, 4); assert.equal(r.cycle_no, 1);
  r = await rec(1, false);
  assert.equal(r.cycle_no, 2);
  r = await rec(2, true); // #2에서 독촉 → 지금 회차(2), 이미 있으니 새 칸 없음
  assert.equal(r.charges, 0);
  assert.equal((await q(`select count(*)::int n from public.fee_rounds where class_id = $1`, [cls]))[0].n, 1);
  assert.equal((await q(`select count(*)::int n from public.sent_notices where class_id = $1`, [cls]))[0].n, 7);
  await q(`update public.fee_charges set paid_on = current_date where student_id = $1`, [s1]);
});

check('0008: cancel_fee_round — 입금 있으면 거절, 없으면 칸까지 지움', async () => {
  const [{ id: round }] = await q(`select id from public.fee_rounds order by id limit 1`);
  await assert.rejects(q(`select public.cancel_fee_round($1)`, [round]), /paid/);
  await q(`update public.fee_charges set paid_on = null`);
  await q(`select public.cancel_fee_round($1)`, [round]);
  assert.equal((await q(`select count(*)::int n from public.fee_charges where round_id = $1`, [round]))[0].n, 0);
});

check('0008: 명단으로 인원 세기 — 켜면 맞추고, 퇴원·반 옮기기에 따라 바뀜', async () => {
  const [{ id: a }] = await q(`insert into public.classes (day, title, parent_code, enrolled) values ('월','가반','0002', 9) returning id`);
  const [{ id: b }] = await q(`insert into public.classes (day, title, parent_code, count_from_roster) values ('화','나반','0003', true) returning id`);
  const [{ id: st }] = await q(`insert into public.students (name, class_id) values ('학생D', $1) returning id`, [a]);
  assert.equal((await q(`select enrolled from public.classes where id = $1`, [a]))[0].enrolled, 9); // 꺼져 있으면 그대로
  await q(`update public.classes set count_from_roster = true where id = $1`, [a]);
  assert.equal((await q(`select enrolled from public.classes where id = $1`, [a]))[0].enrolled, 1);
  await q(`update public.students set class_id = $1 where id = $2`, [b, st]);
  assert.deepEqual((await q(`select id, enrolled from public.classes where id in ($1, $2) order by id`, [a, b])).map(r => r.enrolled), [0, 1]);
  await q(`update public.students set status = 'left' where id = $1`, [st]);
  assert.equal((await q(`select enrolled from public.classes where id = $1`, [b]))[0].enrolled, 0);
  await q(`update public.classes set enrolled = 5 where id = $1`, [b]); // 켜져 있으면 손으로 바꿔도 명단 수
  assert.equal((await q(`select enrolled from public.classes where id = $1`, [b]))[0].enrolled, 0);
});

check('0008: 관리자가 아니면 함수 거절, anon 권한 없음', async () => {
  await db.exec(`set test.uid = ''`);
  await assert.rejects(q(`select public.record_notice(1, 1, 1, 'x', false, false)`), /not admin/);
  await db.exec(`set test.uid = '${ADMIN}'`);
  const grants = await q(`select table_name from information_schema.role_table_grants where grantee = 'anon' and table_name in ('students','fee_rounds','fee_charges')`);
  assert.deepEqual(grants, []);
});
```

- [ ] **Step 3: 실패 확인** — `npm i --no-save --prefix tests/db @electric-sql/pglite@0.2.17` 후 `node tests/db/check.mjs` → 0008이 없어 `students` 없음 오류로 실패.

- [ ] **Step 4: 마이그레이션** — `supabase/migrations/20261205000008_roster.sql`

```sql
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
  class_id bigint not null references public.classes(id) on delete cascade,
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
```

`updated_at`은 `before update` 트리거로 따로 채운다(`after` 트리거에서는 `new`를 바꿔도 소용없다).

```sql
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
```

이어서 함수 두 개:

```sql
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
    insert into public.fee_charges (student_id, class_id, round_id, lessons, amount)
      select s.id, p_class_id, v_round, 4, coalesce(s.fee_override, c.fee_amount)
        from public.students s
       where s.class_id = p_class_id and s.status = 'active'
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
  if exists (select 1 from public.fee_charges where round_id = p_round_id and paid_on is not null) then
    raise exception 'paid';
  end if;
  delete from public.fee_rounds where id = p_round_id;
end;
$$;
revoke execute on function public.cancel_fee_round(bigint) from public, anon;
grant execute on function public.cancel_fee_round(bigint) to authenticated;
```

- [ ] **Step 5: 통과 확인** — `node tests/db/check.mjs` → `4/4 통과`. (실패하면 SQL을 고치고 다시. PGlite와 Supabase Postgres 15의 차이로 의심되는 곳은 보고서에 적는다.)
- [x] **Step 6: 설계서 고치기** — 계획서를 쓸 때 설계서 4.6·4.7을 이미 고쳐 두었다(할 일 없음).
- [ ] **Step 7: 커밋** — `git add tests/db/check.mjs tests/db/.gitignore supabase/migrations/20261205000008_roster.sql && git commit -m "feat(db): 0008 원생 명단·수업료 회차·record_notice·명단으로 인원 세기 + PGlite 시험"`

---

### Task 3: 수업 날짜 마이그레이션 0009

**Files:** Create `supabase/migrations/20261205000009_schedule.sql`; Modify `tests/db/check.mjs`

**Interfaces — Produces:** `classes.start_date`; 표 `holidays(date, name)`, `class_days(id, class_id|null, date, kind 'off'|'extra'|'on')`, `break_checks(month)`; `rpc('list_public_schedule')` → `{ classes: [{ id, start_date, days: [{date, kind}] }], holidays: { 'YYYY-MM-DD': '이름' } }` (`days`에는 그 반 행과 모든 반 휴강 행이 함께)

- [ ] **Step 1: 공휴일 날짜 확인** — 아래 목록을 공식 자료(우주항공청 「월력요항」 2026·2027, 또는 행정안전부 공휴일 안내)와 웹 검색으로 대조한다. 특히 ① 2026 노동절(5/1)·제헌절(7/17)이 법정 공휴일로 바뀌었는지, ② 2026-06-03 지방선거일, ③ 대체공휴일. 다르면 목록을 고치고 보고서에 출처 URL을 적는다. 확인하지 못한 날짜는 넣지 않고 보고서에 적는다(원장이 달력에서 더할 수 있다).

2026: 01-01 신정 · 02-16, 02-17, 02-18 설날 연휴 · 03-01 삼일절 · 03-02 대체공휴일 · 05-05 어린이날 · 05-24 부처님오신날 · 05-25 대체공휴일 · 06-03 지방선거일 · 06-06 현충일 · 08-15 광복절 · 08-17 대체공휴일 · 09-24, 09-25, 09-26 추석 연휴 · 09-28 대체공휴일 · 10-03 개천절 · 10-05 대체공휴일 · 10-09 한글날 · 12-25 성탄절
2027: 01-01 신정 · 02-06, 02-07, 02-08 설날 연휴 · 02-09 대체공휴일 · 03-01 삼일절 · 05-05 어린이날 · 05-13 부처님오신날 · 06-06 현충일 · 08-15 광복절 · 08-16 대체공휴일 · 09-14, 09-15, 09-16 추석 연휴 · 10-03 개천절 · 10-04 대체공휴일 · 10-09 한글날 · 10-11 대체공휴일 · 12-25 성탄절 · 12-27 대체공휴일

- [ ] **Step 2: 확인 쓰기** — `tests/db/check.mjs`의 `// (CHECKS)` 아래(0008 확인 뒤)에 더한다.

```js
check('0009: 표·권한·공개 함수', async () => {
  const [{ id: cls }] = await q(`insert into public.classes (day, title, parent_code, start_date) values ('토','날짜반','0004','2026-12-05') returning id`);
  await q(`insert into public.classes (day, title, parent_code, start_date, is_visible) values ('일','숨긴반','0005','2026-12-06', false)`);
  await q(`insert into public.class_days (class_id, date, kind) values ($1, '2026-12-12', 'off'), ($1, '2026-12-08', 'extra')`, [cls]);
  await q(`insert into public.class_days (class_id, date, kind) values (null, '2026-12-19', 'off')`);
  await assert.rejects(q(`insert into public.class_days (class_id, date, kind) values (null, '2026-12-19', 'off')`)); // 모든 반 휴강은 하루 하나
  await assert.rejects(q(`insert into public.class_days (class_id, date, kind) values (null, '2026-12-20', 'extra')`)); // 모든 반 보강은 없음
  await q(`insert into public.break_checks (month) values ('2027-02')`);
  const pub = (await q(`select public.list_public_schedule() r`))[0].r;
  const mine = pub.classes.find(c => c.id === cls);
  assert.equal(mine.start_date, '2026-12-05');
  assert.deepEqual(mine.days.map(d => `${d.date}:${d.kind}`).sort(), ['2026-12-08:extra', '2026-12-12:off', '2026-12-19:off']);
  assert.ok(!pub.classes.some(c => c.start_date === '2026-12-06'));
  assert.equal(pub.holidays['2026-12-25'], '성탄절');
  const grants = await q(`select table_name from information_schema.role_table_grants where grantee = 'anon' and table_name in ('holidays','class_days','break_checks')`);
  assert.deepEqual(grants, []);
  const fn = await q(`select has_function_privilege('anon', 'public.list_public_schedule()', 'execute') ok`);
  assert.equal(fn[0].ok, true);
});
```

(PGlite가 `date`를 `Date` 객체로 돌려주면 `start_date` 비교가 깨진다. 함수가 `jsonb`를 돌려주므로 문자열로 온다. 그래도 깨지면 `to_char`로 바꾼다.)

- [ ] **Step 3: 실패 확인** — `node tests/db/check.mjs` → 0009 확인 실패.

- [ ] **Step 4: 마이그레이션** — `supabase/migrations/20261205000009_schedule.sql`

```sql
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
grant select, insert, update, delete on public.holidays, public.class_days, public.break_checks to authenticated;
grant all on public.holidays, public.class_days, public.break_checks to service_role;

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
grant execute on function public.list_public_schedule() to anon, authenticated;

insert into public.holidays (date, name) values
('2026-01-01','신정'),('2026-02-16','설날 연휴'),('2026-02-17','설날 연휴'),('2026-02-18','설날 연휴'),
('2026-03-01','삼일절'),('2026-03-02','대체공휴일'),('2026-05-05','어린이날'),('2026-05-24','부처님오신날'),
('2026-05-25','대체공휴일'),('2026-06-03','지방선거일'),('2026-06-06','현충일'),('2026-08-15','광복절'),
('2026-08-17','대체공휴일'),('2026-09-24','추석 연휴'),('2026-09-25','추석 연휴'),('2026-09-26','추석 연휴'),
('2026-09-28','대체공휴일'),('2026-10-03','개천절'),('2026-10-05','대체공휴일'),('2026-10-09','한글날'),
('2026-12-25','성탄절'),
('2027-01-01','신정'),('2027-02-06','설날 연휴'),('2027-02-07','설날 연휴'),('2027-02-08','설날 연휴'),
('2027-02-09','대체공휴일'),('2027-03-01','삼일절'),('2027-05-05','어린이날'),('2027-05-13','부처님오신날'),
('2027-06-06','현충일'),('2027-08-15','광복절'),('2027-08-16','대체공휴일'),('2027-09-14','추석 연휴'),
('2027-09-15','추석 연휴'),('2027-09-16','추석 연휴'),('2027-10-03','개천절'),('2027-10-04','대체공휴일'),
('2027-10-09','한글날'),('2027-10-11','대체공휴일'),('2027-12-25','성탄절'),('2027-12-27','대체공휴일');
```

이 목록은 초안이다. Step 1에서 공식 자료와 다른 날짜는 고치고, 확인하지 못한 날짜는 빼고 보고서에 적는다.

- [ ] **Step 5: 통과 확인** — `node tests/db/check.mjs` → `5/5 통과`.
- [ ] **Step 6: 커밋** — `git commit -m "feat(db): 0009 시작일·공휴일·반 날짜·휴강 확인·list_public_schedule"` (두 파일)

---

### Task 4: 관리자 공용 날짜 모듈과 탭 틀

**Files:** Create `js/admin-schedule.js`; Modify `js/admin.js`(TABS·render 표), `js/admin-common.js`(state)

**Interfaces — Produces:**
- `loadSchedule() → Promise<{ holidays: {iso: name}, days: rows[], checks: Set<'YYYY-MM'> }>` (오류면 throw)
- `scheduleFor(c, sd) → { lessons, breaks }` (`c`: `{ id, start_date, total_steps }`)
- `state.schedule`(마지막으로 불러온 sd), `state.rosterPrefill`(상담 → 명단, 없으면 null)
- 탭 키: `calendar`, `roster` (렌더 함수는 Task 9·8에서. 이 과제에서는 "준비 중" 자리표시 함수로 둔다)

- [ ] **Step 1:** `js/admin-schedule.js`

```js
import { sb } from './admin-common.js';
import { lessonSchedule } from './logic.js';

export async function loadSchedule() {
  const [h, d, b] = await Promise.all([
    sb.from('holidays').select('date, name'),
    sb.from('class_days').select('*'),
    sb.from('break_checks').select('month')
  ]);
  const err = h.error || d.error || b.error;
  if (err) throw err;
  return {
    holidays: Object.fromEntries(h.data.map(x => [x.date, x.name])),
    days: d.data,
    checks: new Set(b.data.map(x => x.month))
  };
}

export function scheduleFor(c, sd) {
  const mine = sd.days.filter(x => x.class_id === c.id);
  return lessonSchedule({
    startDate: c.start_date, totalSteps: c.total_steps, holidays: sd.holidays,
    offs: sd.days.filter(x => x.kind === 'off' && (x.class_id === c.id || x.class_id === null)).map(x => x.date),
    extras: mine.filter(x => x.kind === 'extra').map(x => x.date),
    ons: mine.filter(x => x.kind === 'on').map(x => x.date)
  });
}
```

- [ ] **Step 2:** `js/admin-common.js`의 state를 `{ classes: [], courses: [], consents: [], guides: [], schedule: null, rosterPrefill: null, tab: 'classes' }`로.
- [ ] **Step 3:** `js/admin.js` — TABS를 `[['classes', '반 관리'], ['calendar', '달력'], ['roster', '원생 명단'], ['compose', '공지 만들기'], ['library', '공지 저장소'], ['consults', '상담 신청']]`로, `renderShell`의 render 표에 `calendar: renderCalendarTab, roster: renderRosterTab`를 더한다. 두 함수는 이 과제에서 `js/admin-calendar.js`, `js/admin-roster.js`를 만들어 `export async function renderCalendarTab(panel) { panel.innerHTML = '<p class="empty">준비 중이에요.</p>'; }`(roster도 같은 꼴)로 두고 import한다.
- [ ] **Step 4: 확인** — `for f in js/*.js; do node --check $f; done`, `node --test tests/logic.test.js` 통과. 로컬 미리보기(launch 이름 `beomdavinci`, 포트 5510)에서 `admin.html` 탭 6개가 휴대폰 너비에서 줄바꿈되며 넘치지 않는지 본다(로그인이 없으면 Task 5의 "가짜 연결로 화면 확인" 방법을 쓴다).
- [ ] **Step 5: 커밋** — `feat(admin): 날짜 공용 모듈, 달력·원생 명단 탭 자리`

---

### Task 5: [반 관리] — 수업료·공지 번호·시작일·명단으로 세기, 차시 날짜, 수업일 버튼 줄

**Files:** Modify `js/admin.js`, `admin.html`

**Interfaces — Consumes:** `loadSchedule`, `scheduleFor`(Task 4), `dueLesson`, `todayKST`, `mdKo`, `weekdayKo`(Task 1), DB 칸(Task 2·3)

**가짜 연결로 화면 확인 (이 과제부터 화면 과제 공통):** 실제 자료를 바꾸지 않기 위해, 로컬 `admin.html`이 로그인된 상태에서 콘솔로 `const { sb } = await import('/js/admin-common.js')` 뒤 `sb.from`·`sb.rpc`를 메모리 표로 바꿔 끼우고(다른 탭을 눌렀다 돌아오면 그 가짜 자료로 다시 그린다) 저장 동작을 시험한다. 실제 데이터베이스에는 쓰지 않는다. 로그인이 안 되어 있으면 `sb.auth.getSession`·`signInWithPassword`·`rpc('is_admin')`도 가짜로 바꾸고 로그인 폼을 제출한다.

- [ ] **Step 1: 불러오기** — `renderClassesTab`의 `Promise.all`에 `loadSchedule().then(v => ({ data: v, error: null }), error => ({ data: null, error }))`를 더하고, 성공하면 `state.schedule = sd.data`. 오류 처리는 다른 오류와 같이.

- [ ] **Step 2: 반 정보 칸 바꾸기** — `classCardHtml`의 `fee_every` 칸 줄을 지우고, 정원 줄(grid3) 위에 다음을 넣는다.

```js
      <div class="grid3">
        ${field(c.id, 'start_date', '시작일 (첫 수업 날짜)', c.start_date ?? '', 'type="date"')}
        ${field(c.id, 'fee_amount', '4번 수업료 (원, 비우면 미정)', c.fee_amount ?? '', 'inputmode="numeric"')}
        ${field(c.id, 'notice_no', '지금 공지 번호 (#0~#4, 0은 아직 없음)', c.notice_no ?? 0, 'inputmode="numeric" maxlength="1"')}
      </div>
      <label class="check"><input type="checkbox" name="count_from_roster" ${c.count_from_roster ? 'checked' : ''} /> 현재 인원을 [원생 명단]에서 자동으로 세기</label>
```

"현재 인원" 칸은 `c.count_from_roster`면 `readonly` 속성을 붙이고 라벨을 `현재 인원 (명단에서 자동)`으로.

- [ ] **Step 3: `readForm`** — `fee` 줄들을 지우고 다음으로 바꾼다.

```js
  const feeAmount = optionalInt('fee_amount', 0, 10000000);
  const noticeStr = v('notice_no');
  const start = v('start_date');
  if (!feeAmount.ok) return { error: '4번 수업료는 숫자로 쓰거나 비워 주세요.' };
  if (!/^[0-4]$/.test(noticeStr)) return { error: '지금 공지 번호는 0~4 중 하나로 써 주세요.' };
  if (start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) return { error: '시작일을 날짜로 골라 주세요.' };
```

patch에서 `fee_every: fee.value`를 빼고 `fee_amount: feeAmount.value, notice_no: Number(noticeStr), start_date: start || null, count_from_roster: form.elements.count_from_roster.checked`를 더한다. `count_from_roster`가 켜져 있으면 `enrolled`를 patch에서 뺀다(트리거가 정한다). `addClass`의 insert에서 `fee_every: 4`를 뺀다.

- [ ] **Step 4: 차시 날짜** — `classCardHtml` 진도 상자의 `total-row` 아래에 넣는다.

```js
      ${scheduleLineHtml(c)}
```

```js
function scheduleLineHtml(c) {
  if (!c.start_date || !state.schedule) return '<p class="hint">시작일을 넣으면 차시별 날짜가 보여요. (반 정보 고치기)</p>';
  const { lessons, breaks } = scheduleFor(c, state.schedule);
  const today = todayKST();
  const next = lessons.find(l => l.date >= today);
  const soonBreaks = breaks.filter(b => b.date >= today && b.date <= addDays(today, 28));
  return `<div class="sched-line">
    ${lessons.map(l => `<span class="sched-chip ${l.step === c.current_step ? 'cur' : ''}">${l.step}차시 ${escapeHtml(l.date.slice(5).replace('-', '/'))}(${weekdayKo(l.date)})${l.extra ? ' 보강' : ''}</span>`).join('')}
  </div>
  <p class="hint">${next ? `다음 수업 ${mdKo(next.date)}(${weekdayKo(next.date)}) ${next.step}차시` : '남은 수업이 없어요'}${soonBreaks.map(b => ` · ${mdKo(b.date)} ${escapeHtml(b.reason)}`).join('')}</p>`;
}
```

`admin.html` CSS: `.sched-line { display:flex; flex-wrap:wrap; gap:6px; margin-top:10px; } .sched-chip { font-size:13px; font-weight:700; padding:4px 8px; border-radius:999px; background:#fff; border:1.5px solid var(--line); } .sched-chip.cur { border-color: var(--primary); color: var(--primary-strong); } .hint { font-size:14px; color:var(--sub); font-weight:600; margin-top:8px; }` (`.hint`는 지금 스타일이 없다).

- [ ] **Step 5: 수업일 버튼 줄** — 반 목록 위(`toolbar` 다음)에 `${dueBarHtml()}`.

```js
function dueBarHtml() {
  if (!state.schedule) return '';
  const today = todayKST();
  const rows = state.classes.map(c => ({ c, due: c.start_date ? dueLesson(scheduleFor(c, state.schedule).lessons, c.current_step, today) : null }))
    .filter(x => x.due);
  if (!rows.length) return '';
  return `<div class="card due-bar"><h3>수업일이 된 반</h3>${rows.map(({ c, due }) => `
    <div class="due-row" data-id="${c.id}">
      <span><strong>${mdKo(due.date)}(${weekdayKo(due.date)})</strong> ${escapeHtml(c.day)} ${escapeHtml(c.time)} · ${escapeHtml(c.title)} · ${due.step}차시</span>
      <span class="actions" style="margin-top:0">
        <button class="btn" type="button" data-act="due-step" data-step="${due.step}">진도 ${due.step}로 넘기기</button>
        <button class="btn-ghost" type="button" data-act="due-off" data-date="${due.date}">휴강으로 바꾸기</button>
      </span>
    </div>`).join('')}</div>`;
}
```

`onClassClick`에서 `card` 찾기 전에 처리한다(버튼이 카드 밖에 있다).

```js
  if (act === 'due-step' || act === 'due-off') {
    const id = Number(btn.closest('[data-id]').dataset.id);
    btn.disabled = true;
    const res = act === 'due-step'
      ? await sb.from('classes').update({ current_step: Number(btn.dataset.step) }).eq('id', id)
      : await sb.from('class_days').insert({ class_id: id, date: btn.dataset.date, kind: 'off' });
    if (res.error) { btn.disabled = false; fail(res.error); return; }
    toast(act === 'due-step' ? '진도를 넘겼어요. 그 차시 안내가 학부모님께 보여요.' : '휴강으로 바꿨어요. 뒤 차시 날짜가 한 주씩 밀려요.');
    renderShell();
    return;
  }
```

CSS: `.due-bar h3 { font-weight:800; margin-bottom:6px; } .due-row { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; padding:8px 0; border-top:1.5px solid var(--line); }`

- [ ] **Step 6: 진도 숫자를 눌러도 버튼 줄이 맞게** — `act === 'step'` 처리 뒤에 `if (state.schedule) document.querySelector('.due-bar')?.replaceWith(...)` 대신 간단히: 진도 저장이 성공하면 `const bar = document.querySelector('.due-bar'); const html = dueBarHtml(); if (bar) { if (html) bar.outerHTML = html; else bar.remove(); }` (state.classes는 `replaceCard`가 이미 바꾼다).
- [ ] **Step 7: 확인** — 가짜 연결로: 시작일 저장 → 날짜 줄이 생김, 수업일 지난 반에 버튼 줄, [진도 N로 넘기기] → 줄이 사라짐, [휴강으로 바꾸기] → 날짜가 밀림, 명단으로 세기 켜면 현재 인원 칸 읽기 전용. 휴대폰 너비 넘침 없음. `node --check`, 시험 통과.
- [ ] **Step 8: 커밋** — `feat(admin): 반 관리에 수업료·공지 번호·시작일·명단으로 세기, 차시 날짜, 수업일 버튼 줄`

---

### Task 6: [공지 저장소] — 수업료 공지 문구 따로

**Files:** Modify `js/admin-library.js`

- [ ] **Step 1:** "수강 안내문" 부분을 두 칸으로 나눈다: `blk.data.filter(b => b.is_fee)` → 제목 "수업료 공지 문구", 설명 "[공지 만들기]의 수업료 공지 칸에서 고르는 문구예요. 금액·계좌가 바뀌면 여기서 고쳐요. 여러 개 저장해 두고 반마다 고를 수 있어요."; `!b.is_fee` → 제목 "그 밖의 안내문", 설명 "공지 끝에 넣거나 뺄 문구예요(보강·방학 안내 등)." 각 칸 아래에 새 문구 추가 카드(입력 id를 `blk-new-title-fee`/`blk-new-title-etc` 처럼 나누고, 추가 버튼 `data-lib="block-add" data-fee="1|0"`).
- [ ] **Step 2:** `blockHtml`의 체크 라벨을 "수업료 공지 문구로 쓰기"로. `block-add`는 `btn.dataset.fee === '1'`을 `is_fee`로.
- [ ] **Step 3:** 옛 문구 "반의 수업료 주기에 맞는 차시에 자동으로 체크돼요" 를 모두 지운다(`grep -n "주기" js/admin-library.js` 결과 0).
- [ ] **Step 4: 확인·커밋** — 가짜 연결로 두 칸에 각각 추가·저장·삭제. `feat(library): 수업료 공지 문구와 그 밖의 안내문 나누기`

---

### Task 7: [공지 만들기] — 공지 번호·수업료 칸·record_notice·날짜

**Files:** Modify `js/admin-compose.js`, `admin.html`(CSS 조금)

**Interfaces — Consumes:** `rpc('record_notice')`, `rpc('cancel_fee_round')`, `classes.notice_no/fee_block_id`, `fee_rounds`, `nextNoticeNo`, `feeAutoChecked`, `loadSchedule`/`scheduleFor`, `todayKST`, `koreanDate`.

- [ ] **Step 1: 상태** — `cmp`에 `noticeNo: null, fee: null, feeBlockId: null`. 반을 바꾸면 셋 다 `null`. `renderComposeTab`에서 `if (cmp.noticeNo === null) cmp.noticeNo = nextNoticeNo(c.notice_no);`
- [ ] **Step 2: 불러오기** — `Promise.all`에 `sb.from('fee_rounds').select('id, sent_notice_id, seq').eq('class_id', c.id)`와 `loadSchedule()`(오류는 `{error}`로 감싸기)를 더한다. 날짜 칸 기본값: `cmp.dateText`가 비어 있을 때 `const l = c.start_date ? scheduleFor(c, sd).lessons.find(x => x.step === cmp.step) : null; cmp.dateText = l ? koreanDate(new Date(l.date + 'T12:00:00')) : koreanDate(new Date());` 그리고 책 진도 차시를 바꾸면(`cmp-step` change) `cmp.dateText = null`로 해서 다시 채운다.
- [ ] **Step 3: 위쪽 칸** — `grid3`을 `grid2` 두 줄로: 반 / 책 진도 차시(라벨 "책 진도 차시 (홈페이지 안내)") / 공지 번호(`<select id="cmp-no">` #1~#4, 기본 `cmp.noticeNo`, 옵션 글자 `#N${N === nextNoticeNo(c.notice_no) ? ' (다음 번호)' : ''}`) / 날짜.
- [ ] **Step 4: 수업료 칸** — "수강 안내문" 상자를 둘로.

```js
  const feeBlocks = blocks.filter(b => b.is_fee);
  const otherBlocks = blocks.filter(b => !b.is_fee);
  if (cmp.feeBlockId === null) cmp.feeBlockId = feeBlocks.some(b => b.id === c.fee_block_id) ? c.fee_block_id : (feeBlocks[0]?.id ?? null);
  const feeOn = draft ? draft.fee : feeAutoChecked(cmp.noticeNo);
```

```html
<div class="box">
  <h4>수업료 공지</h4>
  ${feeBlocks.length ? `
  <label class="check" style="margin-top:0"><input type="checkbox" id="cmp-fee" ${feeOn ? 'checked' : ''} /> 이번 공지에 수업료 안내 넣기${feeAutoChecked(cmp.noticeNo) ? ' (#4라 자동 체크)' : ''}</label>
  ${feeBlocks.length > 1 ? `<div class="field"><label for="cmp-fee-block">어떤 문구</label><select id="cmp-fee-block">${feeBlocks.map(b => `<option value="${b.id}" ${b.id === cmp.feeBlockId ? 'selected' : ''}>${escapeHtml(b.title)}</option>`).join('')}</select></div>` : ''}
  <p class="hint">${escapeHtml(feeBlocks.find(b => b.id === cmp.feeBlockId)?.body ?? '')}</p>
  <p class="hint">넣어서 기록하면 이 반 학생들에게 ${cmp.noticeNo === 4 ? '다음 4번' : '이번 회차'} 수업료 칸이 "미납"으로 생겨요(이미 있으면 새로 생기지 않아요).</p>`
  : '<p class="hint">[공지 저장소]의 "수업료 공지 문구"에 문구를 저장하면 여기서 넣을 수 있어요.</p>'}
</div>
<div class="box"><h4>그 밖의 안내문 (넣기/빼기)</h4> …(otherBlocks 로 지금 코드 그대로, "자동 체크" 문구는 뺀다)… </div>
```

`checkedBlock`은 `draft ? draft.blocks.includes(b.id) : false`.

- [ ] **Step 5: 초안·미리보기** — `readDraft()`에 `fee: !!document.getElementById('cmp-fee')?.checked, feeBlockId: Number(document.getElementById('cmp-fee-block')?.value) || cmp.feeBlockId, noticeNo: Number(document.getElementById('cmp-no')?.value) || cmp.noticeNo`. `currentText()`의 `step: cmp.noticeNo`, blocks = 체크된 그 밖의 안내문 + (fee면 고른 수업료 문구 body). `onComposeChange`: `cmp-no` → `cmp.noticeNo = Number(value); cmp.draft = readDraft(); cmp.draft.fee = feeAutoChecked(cmp.noticeNo); renderComposeTab(panel)` (번호를 바꾸면 자동 체크를 다시 정한다), `cmp-fee-block` → `cmp.feeBlockId = Number(value); cmp.draft = readDraft(); renderComposeTab(panel)`, `cmp-fee` → `updatePreview()`.
- [ ] **Step 6: [복사하고 기록]** — `sent_notices` insert를 바꾼다.

```js
    const d = readDraft();
    const todayStr = todayKST();
    const sentToday = cmp.ctx.sent.some(s => todayKST(new Date(s.created_at)) === todayStr);
    const resend = sentToday && confirm('오늘 이 반에 이미 기록한 공지가 있어요.\n다시 보낸 같은 공지인가요?\n\n[확인] 다시 보낸 공지 (공지 번호를 넘기지 않아요)\n[취소] 새 공지로 기록');
    const { data: rec, error: e1 } = await sb.rpc('record_notice', {
      p_class_id: c.id, p_book_step: step, p_notice_no: d.noticeNo, p_body: text, p_with_fee: d.fee, p_resend: resend
    });
    if (e1) { fail(e1, '복사는 됐지만 기록하지 못했어요. 다시 눌러 주세요.'); return; }
    if (d.fee && d.feeBlockId && d.feeBlockId !== c.fee_block_id) {
      await sb.from('classes').update({ fee_block_id: d.feeBlockId }).eq('id', c.id);
    }
```

(`cmp.ctx`에 `sent: sent.data`를 넣는다. 과정 안내 저장 부분은 그대로 둔다.) 성공 알림: `rec.charges ? \`복사하고 기록했어요. 수업료 칸 ${rec.charges}개를 만들었어요.\` : '복사하고 기록했어요. 단톡방에 붙여 넣으세요.'`. 기록 뒤 `cmp.noticeNo = null; cmp.dateText = null;`(다음 번호·날짜로).
- [ ] **Step 7: 보낸 공지 목록** — 줄 제목을 `#${s.notice_no ?? '-'} · 책 ${s.step}차시${s.with_fee ? ' · 수업료' : ''} · 날짜시각`으로. `rounds.find(r => r.sent_notice_id === s.id)`가 있으면 `<button class="btn-danger" data-cmp="cancel-round" data-round="${r.id}">수업료 회차 취소</button>` → `confirm('이 회차의 수업료 칸을 모두 지울까요? (입금된 칸이 있으면 지울 수 없어요)')` → `rpc('cancel_fee_round', { p_round_id })`, 오류 메시지에 `paid`가 있으면 '입금 처리된 학생이 있어 취소할 수 없어요. [원생 명단]에서 먼저 입금을 취소해 주세요.'
- [ ] **Step 8: 확인** — 가짜 연결: #3→#4로 바꾸면 수업료 자동 체크, 미리보기 첫 줄 `M월 D일 #4차시`, 기록 시 `record_notice` 인자, 오늘 두 번째 기록에서 확인 창, 회차 취소. `node --check`·시험 통과.
- [ ] **Step 9: 커밋** — `feat(compose): 공지 번호 #1~#4, 수업료 공지 칸, record_notice, 다시 보낸 공지, 회차 취소, 날짜 자동`

---

### Task 8: [원생 명단] 탭

**Files:** Replace `js/admin-roster.js`(Task 4의 자리표시), Modify `admin.html`(CSS)

**Interfaces — Consumes:** 표 `students`, `fee_charges`, `fee_rounds`, `classes`; `validateStudent`, `firstCharge`, `maskPhone`, `maskReceipt`, `formatPhone`, `todayKST`, `addDays`; `state.rosterPrefill`(`{ name, school, grade, mother_phone }` 또는 null).

- [ ] **Step 1: 파일 전체**

```js
import { sb, state, toast, fail } from './admin-common.js';
import { escapeHtml, formatPhone, maskPhone, maskReceipt, validateStudent, firstCharge, todayKST, addDays } from './logic.js';

const ros = { classId: 'all', q: '', unpaid: false, left: false, openId: null, adding: false, data: null };
const bound = new WeakSet();
const won = n => (n === null || n === undefined ? '금액 미정' : n === 0 ? '면제' : `${Number(n).toLocaleString('ko-KR')}원`);
const classLabel = c => (c ? `${c.day} ${c.time} · ${c.title}` : '반 없음');
const field = (k, label, v, attrs = '') =>
  `<div class="field"><label for="ros-${k}">${label}</label><input id="ros-${k}" name="${k}" value="${escapeHtml(v ?? '')}" ${attrs} /><div class="error" data-err="${k}" hidden></div></div>`;

export async function renderRosterTab(panel) {
  panel.innerHTML = '<p class="empty">불러오는 중…</p>';
  const [st, cl, ch, rd] = await Promise.all([
    sb.from('students').select('*').order('name'),
    sb.from('classes').select('id, day, time, title, fee_amount, notice_no, cycle_no, sort_order').order('sort_order').order('id'),
    sb.from('fee_charges').select('*').order('created_at', { ascending: false }).order('id', { ascending: false }),
    sb.from('fee_rounds').select('id, class_id, seq')
  ]);
  const err = st.error || cl.error || ch.error || rd.error;
  if (err) { fail(err, '원생 명단을 불러오지 못했어요.'); panel.innerHTML = '<p class="empty">불러오지 못했어요. 새로고침해 주세요.</p>'; return; }
  ros.data = { students: st.data, classes: cl.data, charges: ch.data, rounds: rd.data };
  if (state.rosterPrefill) { ros.adding = true; ros.openId = null; }
  panel.innerHTML = ros.adding ? addHtml() : ros.openId ? detailHtml() : listHtml();
  if (ros.adding) fillFirstCharge();
  if (!bound.has(panel)) {
    bound.add(panel);
    panel.addEventListener('click', e => onClick(e, panel));
    panel.addEventListener('change', e => onChange(e, panel));
    panel.addEventListener('input', e => {
      if (e.target.id !== 'ros-q') return;
      ros.q = e.target.value;
      document.getElementById('ros-list').innerHTML = rowsHtml();
    });
  }
}

function hasUnpaid(sid) { return ros.data.charges.some(c => c.student_id === sid && !c.paid_on); }

function filtered() {
  const q = ros.q.trim();
  return ros.data.students.filter(s => (ros.left ? s.status === 'left' : s.status === 'active')
    && (ros.classId === 'all' || String(s.class_id) === String(ros.classId))
    && (!q || s.name.includes(q))
    && (!ros.unpaid || hasUnpaid(s.id)));
}

function listHtml() {
  const { classes, students } = ros.data;
  const unpaid = students.filter(s => s.status === 'active' && hasUnpaid(s.id)).length;
  return `
    <div class="toolbar"><h2>원생 명단 · 미납 ${unpaid}명</h2><button class="btn" type="button" data-ros="add">+ 학생 추가</button></div>
    <div class="card">
      <div class="grid2">
        <div class="field" style="margin-top:0"><label for="ros-class">반</label><select id="ros-class"><option value="all">전체</option>${classes.map(c => `<option value="${c.id}" ${String(ros.classId) === String(c.id) ? 'selected' : ''}>${escapeHtml(classLabel(c))}</option>`).join('')}</select></div>
        <div class="field" style="margin-top:0"><label for="ros-q">이름 검색</label><input id="ros-q" value="${escapeHtml(ros.q)}" autocomplete="off" /></div>
      </div>
      <label class="check"><input type="checkbox" id="ros-unpaid" ${ros.unpaid ? 'checked' : ''} /> 미납만 보기</label>
      <label class="check"><input type="checkbox" id="ros-left" ${ros.left ? 'checked' : ''} /> 퇴원생 보기</label>
    </div>
    <div class="list" id="ros-list" style="margin-top:14px">${rowsHtml()}</div>`;
}

function rowsHtml() {
  const list = filtered();
  if (!list.length) return '<p class="empty">해당하는 학생이 없어요.</p>';
  const yearAgo = addDays(todayKST(), -365);
  return list.map(s => {
    const cls = ros.data.classes.find(c => c.id === s.class_id);
    const mine = ros.data.charges.filter(c => c.student_id === s.id);
    const ch = mine.find(c => !c.paid_on) || mine[0];
    return `
      <div class="card ros-row" data-student="${s.id}">
        <button class="ros-name" type="button" data-ros="open">${escapeHtml(s.name)}</button>
        <div class="line">${escapeHtml(`${s.school} ${s.grade}`.trim() || '-')} · ${escapeHtml(classLabel(cls))}</div>
        <div class="line">어머니 ${escapeHtml(maskPhone(s.mother_phone) || '-')}</div>
        ${ch ? `<label class="check"><input type="checkbox" data-paid="${ch.id}" ${ch.paid_on ? 'checked' : ''} />
          ${won(ch.amount)}${ch.lessons < 4 ? ` (${ch.lessons}번 치)` : ''} · ${ch.paid_on ? `입금 ${ch.paid_on.slice(5).replace('-', '/')}` : '<span class="unpaid">미납</span>'}</label>`
          : '<div class="line">수업료 기록 없음</div>'}
        ${s.status === 'left' && s.left_on && s.left_on <= yearAgo ? '<p class="error">퇴원한 지 1년이 지났어요. 삭제를 검토해 주세요.</p>' : ''}
      </div>`;
  }).join('');
}

function studentFields(s) {
  return `
    <div class="grid2">
      ${field('name', '학생 이름', s.name, 'maxlength="30" autocomplete="off"')}
      ${field('school', '학교', s.school, 'maxlength="40" autocomplete="off"')}
      ${field('grade', '학년', s.grade, 'maxlength="20" autocomplete="off"')}
      ${field('mother_phone', '어머니 연락처', s.mother_phone ? formatPhone(s.mother_phone) : '', 'type="tel" inputmode="tel" maxlength="13" autocomplete="off"')}
      ${field('cash_receipt_no', '현금영수증 번호 (숫자만)', s.cash_receipt_no, 'inputmode="numeric" maxlength="20" autocomplete="off"')}
      <div class="field"><label for="ros-class_id">반</label><select id="ros-class_id" name="class_id"><option value="">(반 없음)</option>${ros.data.classes.map(c => `<option value="${c.id}" ${c.id === s.class_id ? 'selected' : ''}>${escapeHtml(classLabel(c))}</option>`).join('')}</select></div>
      ${field('fee_override', '이 학생만의 4번 수업료 (비우면 반 금액, 0이면 면제)', s.fee_override ?? '', 'inputmode="numeric"')}
      ${field('joined_on', '입학일', s.joined_on || todayKST(), 'type="date"')}
    </div>
    <div class="field"><label for="ros-memo">메모</label><textarea id="ros-memo" name="memo" maxlength="500">${escapeHtml(s.memo || '')}</textarea></div>`;
}

function addHtml() {
  const p = state.rosterPrefill || {};
  return `
    <div class="toolbar"><h2>학생 추가</h2><button class="btn-ghost" type="button" data-ros="back">목록으로</button></div>
    <form class="card" data-ros-form="new">
      ${p.name ? '<p class="hint">상담 신청에서 가져온 내용이에요. 확인하고 반을 골라 주세요.</p>' : ''}
      ${studentFields({ name: p.name, school: p.school, grade: p.grade, mother_phone: p.mother_phone })}
      <div class="box">
        <h4>첫 수업료</h4>
        <label class="check" style="margin-top:0"><input type="checkbox" id="ros-nofirst" /> 첫 수업료 없음 (이미 다니던 학생)</label>
        <div class="grid2">
          ${field('first_lessons', '횟수 (1~4)', '', 'inputmode="numeric" maxlength="1"')}
          ${field('first_amount', '금액 (원, 비우면 미정)', '', 'inputmode="numeric"')}
        </div>
        <p class="hint" id="ros-first-hint">반을 고르면 남은 횟수로 채워져요.</p>
      </div>
      <div class="actions"><button class="btn" type="submit">학생 저장</button></div>
    </form>`;
}

// 반을 고르면 첫 수업료를 채운다 (Task 1 firstCharge)
function fillFirstCharge() {
  const form = document.querySelector('[data-ros-form="new"]');
  if (!form) return;
  const cls = ros.data.classes.find(c => String(c.id) === form.elements.class_id.value);
  const hint = document.getElementById('ros-first-hint');
  if (!cls) { form.elements.first_lessons.value = ''; form.elements.first_amount.value = ''; hint.textContent = '반을 고르면 남은 횟수로 채워져요.'; return; }
  const override = form.elements.fee_override.value.trim();
  const fee = override !== '' && /^\d+$/.test(override) ? Number(override) : cls.fee_amount;
  const round = ros.data.rounds.find(r => r.class_id === cls.id && r.seq === cls.cycle_no + 1);
  const fc = firstCharge({ noticeNo: cls.notice_no, fee, roundReady: !!round });
  form.elements.first_lessons.value = fc.lessons;
  form.elements.first_amount.value = fc.amount ?? '';
  form.dataset.joinRound = fc.joinRound ? String(round.id) : '';
  hint.textContent = fc.joinRound
    ? '이 반은 다음 4번 수업료 안내가 이미 나갔어요. 같은 회차에 4번 치로 넣어요.'
    : `이 반의 마지막 공지가 #${cls.notice_no || '없음'}이라 남은 ${fc.lessons}번 치로 계산했어요. 고칠 수 있어요.`;
}

function detailHtml() {
  const s = ros.data.students.find(x => x.id === ros.openId);
  if (!s) { ros.openId = null; return listHtml(); }
  const charges = ros.data.charges.filter(c => c.student_id === s.id);
  return `
    <div class="toolbar"><h2>${escapeHtml(s.name)}${s.status === 'left' ? ' (퇴원)' : ''}</h2><button class="btn-ghost" type="button" data-ros="back">목록으로</button></div>
    <form class="card" data-ros-form="edit">
      ${studentFields(s)}
      ${s.cash_receipt_no ? `<p class="hint">현금영수증 번호: ${escapeHtml(s.cash_receipt_no)} (목록에서는 ${escapeHtml(maskReceipt(s.cash_receipt_no))})</p>` : ''}
      <div class="actions">
        <button class="btn" type="submit">고친 내용 저장</button>
        ${s.status === 'active'
          ? '<button class="btn-ghost" type="button" data-ros="leave">퇴원</button>'
          : '<button class="btn-ghost" type="button" data-ros="return">재원으로 되돌리기</button><button class="btn-danger" type="button" data-ros="purge">완전히 삭제</button>'}
      </div>
    </form>
    <div class="toolbar"><h2>수업료 기록</h2></div>
    <div class="list">${charges.map(ch => {
      const round = ros.data.rounds.find(r => r.id === ch.round_id);
      const cls = ros.data.classes.find(c => c.id === ch.class_id);
      return `<div class="card" data-charge="${ch.id}">
        <div class="line"><strong>${round ? `${round.seq}회차` : '첫 수업료'}</strong> · ${ch.lessons}번 치 · ${escapeHtml(classLabel(cls))}</div>
        <div class="grid2">
          <div class="field"><label>금액 (원)</label><input name="amount" inputmode="numeric" value="${ch.amount ?? ''}" /></div>
          <div class="field"><label>입금일 (비우면 미납)</label><input name="paid_on" type="date" value="${ch.paid_on ?? ''}" /></div>
        </div>
        <div class="actions"><button class="btn-ghost" type="button" data-ros="charge-save">저장</button></div>
      </div>`;
    }).join('') || '<p class="empty">아직 수업료 기록이 없어요.</p>'}</div>`;
}

function showErrors(form, errors) {
  form.querySelectorAll('[data-err]').forEach(el => { el.hidden = !errors[el.dataset.err]; el.textContent = errors[el.dataset.err] || ''; });
}

async function onChange(e, panel) {
  const t = e.target;
  if (t.id === 'ros-class') { ros.classId = t.value; document.getElementById('ros-list').innerHTML = rowsHtml(); return; }
  if (t.id === 'ros-unpaid' || t.id === 'ros-left') { ros[t.id === 'ros-unpaid' ? 'unpaid' : 'left'] = t.checked; document.getElementById('ros-list').innerHTML = rowsHtml(); return; }
  if ((t.name === 'class_id' || t.name === 'fee_override') && t.form?.dataset.rosForm === 'new') { fillFirstCharge(); return; }
  if (t.dataset.paid) {
    const id = Number(t.dataset.paid);
    if (!t.checked && !confirm('입금 처리를 취소할까요?')) { t.checked = true; return; }
    const paid_on = t.checked ? todayKST() : null;
    const { error } = await sb.from('fee_charges').update({ paid_on }).eq('id', id);
    if (error) { t.checked = !t.checked; fail(error); return; }
    const ch = ros.data.charges.find(c => c.id === id);
    ch.paid_on = paid_on;
    toast(paid_on ? '입금으로 표시했어요' : '입금 표시를 취소했어요');
    document.getElementById('ros-list').innerHTML = rowsHtml();
    panel.querySelector('.toolbar h2').textContent = `원생 명단 · 미납 ${ros.data.students.filter(s => s.status === 'active' && hasUnpaid(s.id)).length}명`;
  }
}

async function onClick(e, panel) {
  const btn = e.target.closest('[data-ros]');
  if (!btn || btn.disabled) return;
  const act = btn.dataset.ros;
  const rerender = () => renderRosterTab(panel);
  if (act === 'add') { ros.adding = true; ros.openId = null; rerender(); return; }
  if (act === 'back') { ros.adding = false; ros.openId = null; state.rosterPrefill = null; rerender(); return; }
  if (act === 'open') { ros.openId = Number(btn.closest('[data-student]').dataset.student); rerender(); return; }
  btn.disabled = true;
  try {
    if (act === 'leave' || act === 'return') {
      const patch = act === 'leave' ? { status: 'left', left_on: todayKST() } : { status: 'active', left_on: null };
      if (act === 'leave' && !confirm('퇴원으로 표시할까요? 명단과 인원에서 빠지고, 남은 미납 기록은 그대로 보여요.')) return;
      const { error } = await sb.from('students').update(patch).eq('id', ros.openId);
      if (error) { fail(error); return; }
      toast(act === 'leave' ? '퇴원으로 표시했어요' : '재원으로 되돌렸어요'); rerender();
    } else if (act === 'purge') {
      if (!confirm('이 학생의 정보와 수업료 기록을 모두 지울까요? 되돌릴 수 없어요.')) return;
      const { error } = await sb.from('students').delete().eq('id', ros.openId);
      if (error) { fail(error, '삭제하지 못했어요.'); return; }
      ros.openId = null; toast('완전히 삭제했어요'); rerender();
    } else if (act === 'charge-save') {
      const box = btn.closest('[data-charge]');
      const amountStr = box.querySelector('[name=amount]').value.trim();
      const paid = box.querySelector('[name=paid_on]').value;
      if (amountStr !== '' && !/^\d+$/.test(amountStr)) { toast('금액은 숫자로 써 주세요'); return; }
      const { error } = await sb.from('fee_charges').update({ amount: amountStr === '' ? null : Number(amountStr), paid_on: paid || null }).eq('id', Number(box.dataset.charge));
      if (error) { fail(error); return; }
      toast('저장했어요'); rerender();
    }
  } finally { btn.disabled = false; }
}
```

그리고 폼 제출(새 학생·고치기). `renderRosterTab`의 bound 블록 안에 `panel.addEventListener('submit', e => onSubmit(e, panel));`를 더한다.

```js
async function onSubmit(e, panel) {
  const form = e.target.closest('[data-ros-form]');
  if (!form) return;
  e.preventDefault();
  const els = form.elements;
  const input = Object.fromEntries(['name', 'school', 'grade', 'mother_phone', 'cash_receipt_no', 'class_id', 'fee_override', 'joined_on', 'memo'].map(k => [k, els[k].value]));
  const { value, errors } = validateStudent(input);
  showErrors(form, errors);
  if (Object.keys(errors).length) return;
  const submit = form.querySelector('[type=submit]');
  submit.disabled = true;
  try {
    if (form.dataset.rosForm === 'edit') {
      const { error } = await sb.from('students').update(value).eq('id', ros.openId);
      if (error) { fail(error); return; }
      toast('저장했어요'); renderRosterTab(panel); return;
    }
    const noFirst = document.getElementById('ros-nofirst').checked;
    const lessonsStr = els.first_lessons.value.trim();
    const amountStr = els.first_amount.value.trim();
    if (!noFirst && value.class_id) {
      if (!/^[1-4]$/.test(lessonsStr)) { toast('첫 수업료 횟수는 1~4로 써 주세요'); return; }
      if (amountStr !== '' && !/^\d+$/.test(amountStr)) { toast('첫 수업료 금액은 숫자로 써 주세요'); return; }
    }
    const { data: st, error } = await sb.from('students').insert(value).select().single();
    if (error) { fail(error, '학생을 저장하지 못했어요.'); return; }
    if (!noFirst && value.class_id) {
      const { error: e2 } = await sb.from('fee_charges').insert({
        student_id: st.id, class_id: value.class_id, round_id: form.dataset.joinRound ? Number(form.dataset.joinRound) : null,
        lessons: Number(lessonsStr), amount: amountStr === '' ? null : Number(amountStr)
      });
      if (e2) { fail(e2, '학생은 저장했지만 첫 수업료를 만들지 못했어요. 학생을 열어 확인해 주세요.'); }
    }
    state.rosterPrefill = null;
    ros.adding = false;
    toast('학생을 추가했어요');
    renderRosterTab(panel);
  } finally { submit.disabled = false; }
}
```

- [ ] **Step 2: CSS** (`admin.html`): `.ros-row .ros-name { font-size:17px; font-weight:800; color:var(--primary-strong); background:none; border:0; padding:0; text-align:left; } .ros-row .line { font-size:15px; color:var(--sub); font-weight:600; } .unpaid { color: var(--danger); }`
- [ ] **Step 3: 확인** — 가짜 연결로: 학생 추가(반 #2인 반 → 2번 치·금액 반값), #4·회차 있는 반 → "같은 회차" 안내, 첫 수업료 없음, 이름 빈칸 오류, 입금 체크/취소, 미납만 보기, 퇴원 → 목록에서 빠짐·퇴원생 보기에서 보임, 완전히 삭제 확인 창, 검색 입력 중 포커스 유지. 휴대폰 너비 넘침 없음.
- [ ] **Step 4: 커밋** — `feat(roster): 원생 명단 탭 — 학생 추가·고치기·퇴원, 첫 수업료, 입금 체크, 미납만 보기`

---

### Task 9: [상담 신청] → [명단에 넣기]

**Files:** Modify `js/admin.js`

- [ ] **Step 1:** 상담 카드의 `actions`에 `<button class="btn-ghost" type="button" data-consult-roster>명단에 넣기</button>`. 클릭 처리(삭제 처리와 같은 리스너 꼴):

```js
    const toRoster = e.target.closest('[data-consult-roster]');
    if (toRoster) {
      const r = data.find(x => x.id === Number(toRoster.closest('[data-consult]').dataset.consult));
      state.rosterPrefill = { name: r.student_name, school: r.school, grade: r.grade, mother_phone: r.mother_phone };
      state.tab = 'roster';
      renderShell();
      return;
    }
```

- [ ] **Step 2: 확인·커밋** — 가짜 연결로 눌러서 학생 추가 화면에 네 칸이 채워지는지. `feat(consults): 상담 신청에서 명단에 넣기`

---

### Task 10: [달력] 탭

**Files:** Replace `js/admin-calendar.js`, Modify `admin.html`(CSS)

**Interfaces — Consumes:** `loadSchedule`, `scheduleFor`, `monthsNeedingBreak`, `todayKST`, `addDays`, `weekdayKo`, `mdKo`; 표 `class_days`, `holidays`, `break_checks`.

- [ ] **Step 1: 파일 전체**

```js
import { sb, toast, fail } from './admin-common.js';
import { escapeHtml, todayKST, addDays, weekdayKo, mdKo, monthsNeedingBreak } from './logic.js';
import { loadSchedule, scheduleFor } from './admin-schedule.js';

const cal = { month: null, sel: null };
const bound = new WeakSet();
const short = c => `${c.day.slice(0, 1)} ${c.title.slice(0, 10)}`;

export async function renderCalendarTab(panel) {
  panel.innerHTML = '<p class="empty">불러오는 중…</p>';
  let sd;
  const cl = await sb.from('classes').select('id, day, time, title, total_steps, current_step, start_date, sort_order').order('sort_order').order('id');
  try { sd = await loadSchedule(); } catch (e) { fail(e, '달력을 불러오지 못했어요.'); panel.innerHTML = '<p class="empty">불러오지 못했어요. 새로고침해 주세요.</p>'; return; }
  if (cl.error) { fail(cl.error, '달력을 불러오지 못했어요.'); panel.innerHTML = '<p class="empty">불러오지 못했어요. 새로고침해 주세요.</p>'; return; }
  const today = todayKST();
  if (!cal.month) cal.month = today.slice(0, 7);
  const classes = cl.data.filter(c => c.start_date);
  const per = classes.map(c => ({ c, ...scheduleFor(c, sd) }));
  const ev = {};
  const push = (d, o) => { (ev[d] ??= []).push(o); };
  per.forEach(({ c, lessons, breaks }) => {
    lessons.forEach(l => push(l.date, { c, kind: l.extra ? 'extra' : 'lesson', text: `${short(c)} ${l.step}차시${l.extra ? ' 보강' : ''}` }));
    breaks.forEach(b => push(b.date, { c, kind: 'off', text: `${short(c)} 휴강` }));
  });

  const need = monthsNeedingBreak({
    lessonDates: per.flatMap(p => p.lessons.map(l => l.date)),
    offDates: sd.days.filter(d => d.kind === 'off').map(d => d.date),
    checked: sd.checks, today, ahead: 3
  });
  const nextYear = String(Number(today.slice(0, 4)) + 1);
  const needHolidays = today.slice(5, 7) === '12' && !Object.keys(sd.holidays).some(d => d.startsWith(nextYear));

  panel.innerHTML = `
    ${need.map(m => `<div class="card notice-row"><span><strong>${Number(m.slice(5))}월</strong> 휴강일을 정해 주세요. 날짜를 누르고 [이 반만 휴강] 또는 [모든 반 휴강]을 고르면 돼요.</span>
      <button class="btn-ghost" type="button" data-cal="no-break" data-month="${m}">이번 달은 휴강 없음</button></div>`).join('')}
    ${needHolidays ? `<div class="card notice-row"><span>${nextYear}년 공휴일이 아직 없어요. 날짜를 눌러 [쉬는 날(공휴일)로 정하기]로 넣거나, 개발 담당에게 공휴일 목록 추가를 부탁해 주세요.</span></div>` : ''}
    ${classes.length < cl.data.length ? `<p class="hint">시작일이 없는 반 ${cl.data.length - classes.length}개는 달력에 나오지 않아요. [반 관리] → 반 정보 고치기에서 시작일을 넣어 주세요.</p>` : ''}
    <div class="toolbar">
      <button class="btn-ghost" type="button" data-cal="prev" aria-label="이전 달">‹ 이전</button>
      <h2>${cal.month.slice(0, 4)}년 ${Number(cal.month.slice(5))}월</h2>
      <button class="btn-ghost" type="button" data-cal="next" aria-label="다음 달">다음 ›</button>
    </div>
    <div class="cal-grid">${['일', '월', '화', '수', '목', '금', '토'].map(w => `<div class="cal-w">${w}</div>`).join('')}${cellsHtml(ev, sd, today)}</div>
    ${cal.sel ? dayPanelHtml(cal.sel, per, sd, cl.data) : '<p class="hint">날짜를 누르면 휴강·보강·공휴일을 고칠 수 있어요.</p>'}`;

  if (!bound.has(panel)) {
    bound.add(panel);
    panel.addEventListener('click', e => onClick(e, panel));
  }
}

function cellsHtml(ev, sd, today) {
  const first = `${cal.month}-01`;
  const startPad = new Date(`${first}T12:00:00Z`).getUTCDay();
  let html = '';
  for (let i = 0; i < startPad; i++) html += '<div class="cal-cell pad"></div>';
  for (let d = first; d.slice(0, 7) === cal.month; d = addDays(d, 1)) {
    const hol = sd.holidays[d];
    const items = ev[d] || [];
    html += `<button type="button" class="cal-cell ${d === today ? 'today' : ''} ${d === cal.sel ? 'sel' : ''} ${hol ? 'hol' : ''}" data-cal="day" data-date="${d}">
      <span class="cal-d">${Number(d.slice(8))}</span>${hol ? `<span class="cal-h">${escapeHtml(hol)}</span>` : ''}
      ${items.map(x => `<span class="cal-e ${x.kind}">${escapeHtml(x.text)}</span>`).join('')}</button>`;
  }
  return html;
}

function dayPanelHtml(date, per, sd, allClasses) {
  const hol = sd.holidays[date];
  const allOff = sd.days.find(d => d.class_id === null && d.date === date);
  const wd = new Date(`${date}T12:00:00Z`).getUTCDay();
  const rows = per.filter(p => p.lessons.some(l => l.date === date) || p.breaks.some(b => b.date === date)
    || (p.c.start_date <= date && new Date(`${p.c.start_date}T12:00:00Z`).getUTCDay() === wd));
  const rowHtml = ({ c, lessons, breaks }) => {
    const l = lessons.find(x => x.date === date);
    const b = breaks.find(x => x.date === date);
    const own = sd.days.find(d => d.class_id === c.id && d.date === date);
    let state = '수업 없음 (모든 차시가 끝났어요)';
    let buttons = '';
    if (l && !l.extra) { state = `${l.step}차시 수업`; buttons = `<button class="btn-ghost" type="button" data-cal="off" data-class="${c.id}">이 반만 휴강</button>`; }
    else if (l && l.extra) { state = `${l.step}차시 보강`; buttons = `<button class="btn-ghost" type="button" data-cal="clear" data-class="${c.id}">보강 취소</button>`; }
    else if (b && own?.kind === 'off') { state = '휴강 (이 반만)'; buttons = `<button class="btn-ghost" type="button" data-cal="clear" data-class="${c.id}">수업으로 되돌리기</button>`; }
    else if (b && allOff) { state = '휴강 (모든 반)'; }
    else if (b && hol) { state = `${hol} 휴강`; buttons = `<button class="btn-ghost" type="button" data-cal="on" data-class="${c.id}">이 반은 이 날 수업함</button>`; }
    return `<div class="due-row"><span><strong>${escapeHtml(c.day)} ${escapeHtml(c.time)} · ${escapeHtml(c.title)}</strong> · ${state}</span><span class="actions" style="margin-top:0">${buttons}</span></div>`;
  };
  return `
    <div class="card cal-panel">
      <h3>${mdKo(date)}(${weekdayKo(date)})${hol ? ` · ${escapeHtml(hol)}` : ''}${allOff ? ' · 모든 반 휴강' : ''}</h3>
      ${rows.map(rowHtml).join('') || '<p class="hint">이 날 수업하는 반이 없어요.</p>'}
      <div class="actions">
        ${allOff ? '<button class="btn-ghost" type="button" data-cal="all-on">모든 반 휴강 되돌리기</button>' : '<button class="btn-ghost" type="button" data-cal="all-off">모든 반 휴강</button>'}
        ${hol ? '<button class="btn-ghost" type="button" data-cal="hol-del">공휴일에서 빼기</button>' : ''}
      </div>
      ${hol ? '' : `<div class="grid2"><div class="field"><label for="cal-hol-name">쉬는 날 이름</label><input id="cal-hol-name" maxlength="30" placeholder="예: 임시공휴일" /></div>
        <div class="actions" style="align-items:end"><button class="btn-ghost" type="button" data-cal="hol-add">쉬는 날(공휴일)로 정하기</button></div></div>`}
      <div class="grid2"><div class="field"><label for="cal-extra">보강 추가할 반</label><select id="cal-extra">${allClasses.filter(c => c.start_date).map(c => `<option value="${c.id}">${escapeHtml(c.day)} ${escapeHtml(c.time)} · ${escapeHtml(c.title)}</option>`).join('')}</select></div>
        <div class="actions" style="align-items:end"><button class="btn-ghost" type="button" data-cal="extra">이 날 보강 추가</button></div></div>
    </div>`;
}

async function onClick(e, panel) {
  const btn = e.target.closest('[data-cal]');
  if (!btn || btn.disabled) return;
  const act = btn.dataset.cal;
  const rerender = () => renderCalendarTab(panel);
  if (act === 'prev' || act === 'next') {
    const [y, m] = cal.month.split('-').map(Number);
    cal.month = new Date(Date.UTC(y, m - 1 + (act === 'next' ? 1 : -1), 1)).toISOString().slice(0, 7);
    cal.sel = null; rerender(); return;
  }
  if (act === 'day') { cal.sel = btn.dataset.date === cal.sel ? null : btn.dataset.date; rerender(); return; }
  btn.disabled = true;
  const date = cal.sel;
  const classId = btn.dataset.class ? Number(btn.dataset.class) : null;
  const setClassDay = async kind => {
    const r1 = await sb.from('class_days').delete().eq('class_id', classId).eq('date', date);
    if (r1.error) return r1;
    return kind ? sb.from('class_days').insert({ class_id: classId, date, kind }) : r1;
  };
  let res;
  let msg = '바꿨어요. 뒤 차시 날짜를 다시 계산했어요.';
  if (act === 'off') res = await setClassDay('off');
  else if (act === 'on') res = await setClassDay('on');
  else if (act === 'clear') res = await setClassDay(null);
  else if (act === 'extra') { const id = Number(document.getElementById('cal-extra').value); res = await sb.from('class_days').delete().eq('class_id', id).eq('date', date); if (!res.error) res = await sb.from('class_days').insert({ class_id: id, date, kind: 'extra' }); }
  else if (act === 'all-off') res = await sb.from('class_days').insert({ class_id: null, date, kind: 'off' });
  else if (act === 'all-on') res = await sb.from('class_days').delete().is('class_id', null).eq('date', date);
  else if (act === 'hol-del') { if (!confirm('이 날을 공휴일에서 뺄까요? 모든 반이 이 날 수업하는 것으로 계산돼요.')) { btn.disabled = false; return; } res = await sb.from('holidays').delete().eq('date', date); }
  else if (act === 'hol-add') { const name = document.getElementById('cal-hol-name').value.trim() || '쉬는 날'; res = await sb.from('holidays').insert({ date, name }); }
  else if (act === 'no-break') { res = await sb.from('break_checks').insert({ month: btn.dataset.month }); msg = '알겠어요. 이번 달은 휴강 없이 계산해요.'; }
  if (res?.error) { btn.disabled = false; fail(res.error); return; }
  toast(msg);
  rerender();
}
```

- [ ] **Step 2: CSS** (`admin.html`)

```css
.cal-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.cal-w { text-align: center; font-size: 13px; font-weight: 800; color: var(--sub); padding: 4px 0; }
.cal-cell { min-height: 84px; background: #fff; border: 1.5px solid var(--line); border-radius: 10px; padding: 4px; text-align: left; display: flex; flex-direction: column; gap: 2px; overflow: hidden; }
.cal-cell.pad { background: transparent; border: 0; }
.cal-cell.today { border-color: var(--primary); }
.cal-cell.sel { box-shadow: 0 0 0 3px var(--primary-soft); border-color: var(--primary-strong); }
.cal-cell.hol .cal-d, .cal-h { color: var(--danger); }
.cal-d { font-weight: 800; font-size: 14px; }
.cal-h { font-size: 11px; font-weight: 800; }
.cal-e { font-size: 11px; font-weight: 700; line-height: 1.25; border-radius: 6px; padding: 1px 4px; background: var(--primary-faint); word-break: keep-all; }
.cal-e.off { background: #eee; color: var(--sub); text-decoration: line-through; }
.cal-e.extra { background: var(--primary-soft); }
.cal-panel { margin-top: 14px; } .cal-panel h3 { font-weight: 800; margin-bottom: 6px; }
.notice-row { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 10px; }
@media (max-width: 560px) { .cal-cell { min-height: 64px; } .cal-e { font-size: 10px; } }
```

- [ ] **Step 3: 확인** — 가짜 연결로: 이번 달 칸에 반·차시, 공휴일 빨간색, 날짜 누르면 아래에 선택지, [이 반만 휴강] → 그 반 뒤 차시가 한 주씩 밀림, [수업으로 되돌리기], [모든 반 휴강]/[되돌리기], [보강 추가], [이 반은 이 날 수업함], [공휴일에서 빼기]/[쉬는 날로 정하기], 휴강 없는 달 알림과 [이번 달은 휴강 없음]. 375px에서 가로 넘침 없음(`document.documentElement.scrollWidth <= innerWidth`).
- [ ] **Step 4: 커밋** — `feat(calendar): 달력 탭 — 반별 차시 날짜, 휴강·보강·공휴일 고치기, 휴강 없는 달 알림`

---

### Task 11: 홈페이지 날짜

**Files:** Modify `js/public.js`, `index.html`

**Interfaces — Consumes:** `rpc('list_public_schedule')`(Task 3), `lessonSchedule`, `todayKST`, `addDays`, `weekdayKo`, `mdKo`(Task 1).

- [ ] **Step 1: 불러오기** — `public.js` 위쪽 `let schedule = null;`. `loadClasses()`와 미리보기 분기 모두에서 쓰도록 함수를 더한다.

```js
async function loadSchedule() {
  const { data, error } = await sb.rpc('list_public_schedule');
  if (error) { console.error(error); return; } // 날짜 없이도 홈페이지는 그대로 보인다
  schedule = data;
  if (classes.length) renderCourses();
}

function lessonsOf(item) {
  const s = schedule?.classes?.find(x => x.id === item.id);
  if (!s) return null;
  return lessonSchedule({
    startDate: s.start_date, totalSteps: item.total_steps, holidays: schedule.holidays || {},
    offs: s.days.filter(d => d.kind === 'off').map(d => d.date),
    extras: s.days.filter(d => d.kind === 'extra').map(d => d.date),
    ons: s.days.filter(d => d.kind === 'on').map(d => d.date)
  });
}
```

맨 아래 시작 부분에서 `loadClasses();` 옆(미리보기 분기 포함 두 곳)에 `loadSchedule();`.

- [ ] **Step 2: 점에 날짜** — `renderDots(item)`가 `sched`를 받아 점 안에 날짜를 넣는다.

```js
function renderDots(item, sched) {
  let html = '';
  for (let i = 1; i <= item.total_steps; i++) {
    let cls = 'wait';
    if (i < item.current_step) cls = 'done';
    else if (i === item.current_step) cls = 'current';
    const l = sched?.lessons.find(x => x.step === i);
    const when = l ? `${Number(l.date.slice(5, 7))}/${Number(l.date.slice(8))}` : '';
    const label = `${i}차시${l ? ` ${mdKo(l.date)}${i > item.current_step ? ' 예정' : ''}` : ''} 안내`;
    html += `<button class="dot ${cls}" type="button" aria-label="${label}" data-class="${item.id}" data-step="${i}"><b>${i}</b>${when ? `<small>${when}</small>` : ''}</button>`;
  }
  return html;
}
```

`renderCourses`에서 `const sched = lessonsOf(item);` 후 `renderDots(item, sched)`, 그리고 `step-chip` 아래에:

```js
${sched ? scheduleNoteHtml(item, sched) : ''}
```

```js
function scheduleNoteHtml(item, sched) {
  const today = todayKST();
  const next = sched.lessons.find(l => l.date >= today);
  const offs = sched.breaks.filter(b => b.date >= today && b.date <= addDays(today, 28));
  return `<p class="sched-note">${next ? `다음 수업 <strong>${mdKo(next.date)}(${weekdayKo(next.date)}) ${next.step}차시</strong>` : '모든 차시가 끝났습니다.'}${offs.map(b => `<br>${mdKo(b.date)}(${weekdayKo(b.date)}) ${escapeHtml(b.reason)}`).join('')}</p>`;
}
```

import 줄에 `lessonSchedule, todayKST, addDays, weekdayKo, mdKo`를 더한다.

- [ ] **Step 3: 차시 안내 창** — `openDotInfo`의 `<p id="modalSub">`를 `${step}차시 안내${l ? ` · ${mdKo(l.date)}(${weekdayKo(l.date)})${step > cur ? ' 예정' : ''}` : ''}`로(`const l = lessonsOf(item)?.lessons.find(x => x.step === step);`).
- [ ] **Step 4: CSS** (`index.html`) — `.dot`을 `width: 44px; height: 44px; flex-direction: column; line-height: 1.05;`로, `.dot small { font-size: 9.5px; font-weight: 700; } .dot b { font-size: 13px; }`, `.sched-note { margin-top: 10px; font-size: 14px; color: var(--sub); line-height: 1.7; font-weight: 600; } .sched-note strong { color: var(--primary-strong); }`. 점이 원 안에 두 줄로 들어가는지, 10차시 반이 375px에서 줄바꿈되며 넘치지 않는지.
- [ ] **Step 5: 확인** — `node --check js/public.js`. 로컬 `index.html`(실제 DB에는 아직 0009가 없어 `list_public_schedule`가 오류) → 날짜 없이 지금과 똑같이 보이는지(오류에도 안전한지) 본다. 날짜가 붙은 모습은 미리보기 모드(`?preview`)에서 `schedule`에 시험 자료를 넣는 분기를 쓰지 않고, Task 12에서 0009 적용 뒤 실제 화면으로 확인한다.
- [ ] **Step 6: 커밋** — `feat(public): 홈페이지 차시 점에 날짜·예정, 다음 수업과 4주 안 휴강`

---

### Task 12: 정리·배포 (원장과 함께)

- [ ] **Step 1: 전체 확인** — `node --test tests/logic.test.js`, `node tests/db/check.mjs`, `for f in js/*.js; do node --check $f; done` 모두 통과. `git grep -n "fee_every" js/` → 반 관리·공지에서 더 쓰지 않는지(남아도 되는 곳: 없음).
- [ ] **Step 2: 원장에게 적용 부탁** — 원장 터미널에서 `cd "$HOME\OneDrive\바탕 화면\beomdavinci-site"` → `git switch stage2-roster`가 아니라, **마이그레이션 파일만 있으면 되므로** 가지에서 `npx supabase@2.104.0 db push` (0008, 0009 두 개가 나오는지 확인하고 Y). 적용 결과를 터미널에서 읽어 확인한다.
- [ ] **Step 3: 합치고 올리기** — `git switch main && git merge --ff-only stage2-roster && GIT_TERMINAL_PROMPT=0 timeout 60 git push -q origin main`. 실제 주소에서 `js/admin-roster.js`가 내려오는지 확인.
- [ ] **Step 4: 실제 확인 (읽기 위주)** — 로그인된 관리자 화면에서: 탭 6개, 반 관리 칸(시작일·4번 수업료·공지 번호·명단으로 세기), 달력이 열림, 원생 명단 빈 목록, 공지 만들기 수업료 칸. 로그아웃 상태 홈페이지가 그대로 보이는지, `students` 표를 anon으로 읽으면 거절되는지(`fetch(SUPABASE_URL + '/rest/v1/students?select=id', { headers: { apikey: ANON } })` → 401/빈 배열이 아니라 권한 오류).
- [ ] **Step 5: 원장 안내** — 설계서 6절 "처음 쓰는 순서"(반마다 4번 수업료·지금 공지 번호·시작일, 달력에서 지난 휴강 맞추기, 명단 넣기, 명단으로 세기 켜기)를 화면 이름 그대로 안내.
- [ ] **Step 6: 기록** — 메모리 `project-beomdavinci-site.md`에 main 커밋·적용한 마이그레이션·남은 것.
