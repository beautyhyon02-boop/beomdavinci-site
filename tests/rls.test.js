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

test('anon은 get_lesson_notes를 직접 못 부른다', async () => {
  const [first] = await (await rpc('list_public_classes')).json();
  const res = await rpc('get_lesson_notes', { p_class_id: first.id, p_code: '0000' });
  assert.ok(!res.ok);
});

const FN_URL = `${SUPABASE_URL}/functions/v1/lesson-guide`;
const FN_HEADERS = { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` };

test('함수에 틀린 코드면 wrong', async (t) => {
  const [first] = await (await rpc('list_public_classes')).json();
  const res = await fetch(FN_URL, { method: 'POST', headers: FN_HEADERS, body: JSON.stringify({ class_id: first.id, code: '0000' }) });
  if (res.status === 404) { t.skip('lesson-guide 미배포'); return; }
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(['wrong', 'locked'].includes(body.status), JSON.stringify(body));
});

test('anon은 잠금 풀기를 못 부른다', async () => {
  const res = await rpc('reset_code_attempts', { p_class_id: 1 });
  assert.ok(!res.ok);
});

test('맞는 코드면 ok(환경변수 있을 때만)', { skip: !process.env.TEST_CLASS_ID }, async () => {
  const res = await fetch(FN_URL, {
    method: 'POST',
    headers: FN_HEADERS,
    body: JSON.stringify({ class_id: Number(process.env.TEST_CLASS_ID), code: process.env.TEST_CODE, consent: { student_name: '검사', agreed: true, version: '2026-11-29' } })
  });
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
