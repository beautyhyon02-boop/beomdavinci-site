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
  assert.equal(a.errors.school, '학교를 입력해 주세요.');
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

test('previewClasses: 고치던 값을 얹고 보이는 반만, 코드는 빼고', async () => {
  const { previewClasses } = await import('../js/logic.js');
  const row = (id, sort_order, extra = {}) => ({ id, day: '월', time: '7시', type: '탐구', title: `반${id}`, subtitle: '', curriculum: ['가'], total_steps: 9, current_step: 1, capacity: null, enrolled: 0, sort_order, is_visible: true, parent_code: '1234', ...extra });
  const rows = [row(1, 2), row(2, 1), row(3, 0, { is_visible: false })];
  const saved = previewClasses(rows, {});
  assert.deepEqual(saved.map(c => c.id), [2, 1]);
  assert.ok(!JSON.stringify(saved).includes('1234'));
  const d = { day: '화', time: '8시', type: '탐구', title: ' 새 제목 ', subtitle: '소개', curriculum: '하나\n\n 둘 ', capacity: '8', enrolled: '여덟', sort_order: '0', is_visible: true };
  const out = previewClasses(rows, { 1: d, 2: { ...d, is_visible: false } });
  assert.deepEqual(out.map(c => c.id), [1]);
  assert.equal(out[0].title, '새 제목');
  assert.deepEqual(out[0].curriculum, ['하나', '둘']);
  assert.equal(out[0].capacity, 8);
  assert.equal(out[0].enrolled, 0);
  assert.equal(previewClasses([row(1, 1, { capacity: 5 })], { 1: { ...d, capacity: '' } })[0].capacity, null);
});

test('isBlankNote·effectiveNote: 날짜 한 줄은 내용 없음, 반만의 안내가 과정 안내보다 먼저', async () => {
  const { isBlankNote, effectiveNote } = await import('../js/logic.js');
  assert.equal(isBlankNote(''), true);
  assert.equal(isBlankNote(null), true);
  assert.equal(isBlankNote('12월 5일 #3차시\n'), true);
  assert.equal(isBlankNote('12월 5일 #3차시\n이번 시간에는 LLM'), false);
  assert.equal(effectiveNote('12월 5일 #3차시', '과정 글'), '과정 글');
  assert.equal(effectiveNote('반 글', '과정 글'), '반 글');
  assert.equal(effectiveNote(undefined, undefined), '');
});
