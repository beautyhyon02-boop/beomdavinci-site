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
await db.exec(`
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`);
const migDir = join(here, '..', '..', 'supabase', 'migrations');
for (const f of readdirSync(migDir).filter(f => f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync(join(migDir, f), 'utf8'));
}
await db.exec(`insert into auth.users values ('${ADMIN}'); insert into public.admins (user_id) values ('${ADMIN}'); set test.uid = '${ADMIN}';`);

const checks = [];
const check = (name, fn) => checks.push([name, fn]);
// ---- 과제별 확인을 아래에 더한다 ----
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
  await q(`update public.fee_charges set paid_on = null where round_id = $1`, [round]);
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
  await db.exec(`set role anon`);
  try {
    await assert.rejects(q(`select * from public.students`), /permission denied/);
    await assert.rejects(q(`select public.record_notice(1, 1, 1, 'x', false, false)`), /permission denied/);
  } finally { await db.exec(`reset role`); }
});

check('0008: 수업료 회차가 있는 반은 지울 수 없음, 없는 반은 지워짐', async () => {
  const [{ id: c1 }] = await q(`insert into public.classes (day, title, parent_code, fee_amount) values ('수','회차반','0004',10000) returning id`);
  await q(`insert into public.students (name, class_id) values ('학생E', $1)`, [c1]);
  await q(`select public.record_notice($1, 1, 4, '본문', true, false)`, [c1]);
  await assert.rejects(q(`delete from public.classes where id = $1`, [c1]), /foreign key|violates/);
  const [{ id: c2 }] = await q(`insert into public.classes (day, title, parent_code) values ('목','빈반','0005') returning id`);
  await q(`delete from public.classes where id = $1`, [c2]);
  assert.equal((await q(`select count(*)::int n from public.classes where id = $1`, [c2]))[0].n, 0);
});

check('0008: 중간에 들어온 학생 — 첫 수업료가 있는 회차(seq)에는 독촉 칸을 또 만들지 않음', async () => {
  const [{ id: cls }] = await q(`insert into public.classes (day, title, parent_code, fee_amount) values ('금','중간반','0006',10000) returning id`);
  await q(`insert into public.students (name, class_id) values ('학생F', $1), ('학생G', $1)`, [cls]);
  const rec = async (no, fee) => (await q(`select public.record_notice($1, 1, $2, '본문', $3, false) r`, [cls, no, fee]))[0].r;
  let r = await rec(1, false);
  assert.equal(r.cycle_no, 1);
  const [{ id: j }] = await q(`insert into public.students (name, class_id) values ('학생H', $1) returning id`, [cls]);
  await q(`insert into public.fee_charges (student_id, class_id, round_id, lessons, amount, seq) values ($1, $2, null, 3, 7500, 1)`, [j, cls]);
  r = await rec(2, true); // 지금 회차(1) 독촉 → 학생H는 이미 첫 수업료가 있음
  assert.equal(r.charges, 2);
  const mine = async () => (await q(`select seq from public.fee_charges where student_id = $1 order by seq`, [j])).map(x => x.seq);
  assert.deepEqual(await mine(), [1]);
  r = await rec(3, true);
  assert.equal(r.charges, 0);
  assert.deepEqual(await mine(), [1]);
  r = await rec(4, true); // 다음 회차(2)
  assert.equal(r.charges, 3);
  assert.deepEqual(await mine(), [1, 2]);
  const seqs = await q(`select fr.seq, c.seq cseq from public.fee_charges c join public.fee_rounds fr on fr.id = c.round_id where c.class_id = $1`, [cls]);
  assert.ok(seqs.every(x => x.seq === x.cseq)); // 공지로 만든 칸에도 회차가 적힘
});

check('0009: 표·권한·공개 함수', async () => {
  const [{ id: cls }] = await q(`insert into public.classes (day, title, parent_code, start_date) values ('토','날짜반','0004','2026-12-05') returning id`);
  await q(`insert into public.classes (day, title, parent_code, start_date, is_visible) values ('일','숨긴반','0005','2026-12-06', false)`);
  await q(`insert into public.class_days (class_id, date, kind) values ($1, '2026-12-12', 'off'), ($1, '2026-12-08', 'extra')`, [cls]);
  await q(`insert into public.class_days (class_id, date, kind) values (null, '2026-12-19', 'off')`);
  await assert.rejects(q(`insert into public.class_days (class_id, date, kind) values (null, '2026-12-19', 'off')`)); // 모든 반 휴강은 하루 하나
  await assert.rejects(q(`insert into public.class_days (class_id, date, kind) values (null, '2026-12-20', 'extra')`)); // 모든 반 보강은 없음
  await q(`insert into public.break_checks (month) values ('2027-02')`);
  const pub = (await q(`select public.list_public_schedule() r`))[0].r;
  const mine = pub.classes.find(c => Number(c.id) === Number(cls));
  assert.equal(mine.start_date, '2026-12-05');
  assert.deepEqual(mine.days.map(d => `${d.date}:${d.kind}`).sort(), ['2026-12-08:extra', '2026-12-12:off', '2026-12-19:off']);
  assert.ok(!pub.classes.some(c => c.start_date === '2026-12-06'));
  assert.equal(pub.holidays['2026-12-25'], '성탄절');
  const grants = await q(`select table_name from information_schema.role_table_grants where grantee = 'anon' and table_name in ('holidays','class_days','break_checks')`);
  assert.deepEqual(grants, []);
  const fn = await q(`select has_function_privilege('anon', 'public.list_public_schedule()', 'execute') ok`);
  assert.equal(fn[0].ok, true);
});

check('0010: start_fee_round — 공지 없이 회차, 다음 회차는 +1, 퇴원생·이미 칸 있는 학생 빼기', async () => {
  const [{ id: cls }] = await q(`insert into public.classes (day, title, parent_code, fee_amount) values ('수','체크반','0010',200000) returning id`);
  const [{ id: a }] = await q(`insert into public.students (name, class_id, mother_phone) values ('김 하늘', $1, '01012345678') returning id`, [cls]);
  const [{ id: b }] = await q(`insert into public.students (name, class_id, fee_override) values ('학생F', $1, 0) returning id`, [cls]);
  await q(`insert into public.students (name, class_id, status) values ('학생G', $1, 'left')`, [cls]);
  const start = async () => (await q(`select public.start_fee_round($1) r`, [cls]))[0].r;
  let r = await start();
  assert.equal(r.seq, 1); assert.equal(r.charges, 2);
  r = await start();
  assert.equal(r.seq, 2); assert.equal(r.charges, 2);
  r = await start();
  assert.equal(r.seq, 3);
  assert.equal((await q(`select cycle_no from public.classes where id = $1`, [cls]))[0].cycle_no, 2); // 공지 셈도 따라옴
  // 버튼만 쓰다가 공지를 시작: #1 → cycle 3, #4 수업료 → 새 회차 4 에 칸이 생김(지난 회차로 되돌아가지 않음)
  await q(`select public.record_notice($1, 1, 1, 'x', false, false)`, [cls]);
  const rn = (await q(`select public.record_notice($1, 1, 4, 'x', true, false) r`, [cls]))[0].r;
  assert.equal(rn.charges, 2);
  assert.deepEqual((await q(`select seq from public.fee_charges where student_id = $1 order by seq`, [b])).map(x => x.seq), [1, 2, 3, 4]);
  // 첫 수업료만 있는 반(공지·회차 없음): 버튼은 첫 수업료 회차(1)를 건너 2로, 빈 회차는 안 만듦
  const [{ id: c2 }] = await q(`insert into public.classes (day, title, parent_code, fee_amount) values ('목','첫반','0011',100) returning id`);
  const [{ id: j }] = await q(`insert into public.students (name, class_id) values ('학생H', $1) returning id`, [c2]);
  await q(`insert into public.fee_charges (student_id, class_id, lessons, amount, seq) values ($1, $2, 2, 50, 1)`, [j, c2]);
  assert.equal((await q(`select public.start_fee_round($1) r`, [c2]))[0].r.seq, 2);
  await q(`update public.students set status = 'left' where id = $1`, [j]);
  await assert.rejects(q(`select public.start_fee_round($1)`, [c2]), /nothing to bill/);
  assert.equal((await q(`select count(*)::int n from public.fee_rounds where class_id = $1`, [c2]))[0].n, 1);
  await db.exec(`set test.uid = ''`);
  await assert.rejects(q(`select public.start_fee_round($1)`, [cls]), /not admin/);
  await db.exec(`set test.uid = '${ADMIN}'`);
});

check('0010: parent_fee_status — 이름+전화 뒤 4자리, 미납·면제·미정, 틀리면 10번에 잠김, 바깥 권한 없음', async () => {
  const [{ id: cls }] = await q(`select id from public.classes where title = '체크반'`);
  const st = async (name, p4) => (await q(`select public.parent_fee_status($1, $2, $3) r`, [cls, name, p4]))[0].r;
  assert.equal(await st('김하늘', '5678'), 'unpaid'); // 띄어쓰기 달라도 같은 이름
  await q(`update public.fee_charges set paid_on = current_date where student_id = (select id from public.students where name = '김 하늘')`);
  assert.equal(await st(' 김 하늘 ', '5678'), 'paid');
  await q(`update public.fee_charges set paid_on = null, amount = null where student_id = (select id from public.students where name = '김 하늘')`);
  assert.equal(await st('김하늘', '5678'), 'paid'); // 금액 미정은 학부모에게 미납으로 안 보임
  assert.equal(await st('김하늘', '1234'), 'nomatch');
  assert.equal(await st('학생F', ''), 'nomatch'); // 전화 없는 학생은 못 찾음
  for (let i = 0; i < 8; i++) await st('없는학생', '0000');
  assert.equal(await st('김하늘', '5678'), 'locked');
  await db.exec(`set role anon`);
  try {
    await assert.rejects(q(`select public.parent_fee_status(1, 'x', '0000')`), /permission denied/);
    await assert.rejects(q(`select * from public.family_attempts`), /permission denied/);
    await assert.rejects(q(`select public.start_fee_round(1)`), /permission denied/);
  } finally { await db.exec(`reset role`); }
  await db.exec(`set role authenticated`);
  try { await assert.rejects(q(`select public.parent_fee_status(1, 'x', '0000')`), /permission denied/); }
  finally { await db.exec(`reset role`); }
});

let failed = 0;
for (const [name, fn] of checks) {
  try { await fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message); }
}
console.log(`${checks.length - failed}/${checks.length} 통과`);
process.exit(failed ? 1 : 0);
