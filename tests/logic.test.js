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

test('chargeSeq: #1~#3이면 지금 회차, #4나 공지 없음이면 다음 회차', async () => {
  const { chargeSeq } = await import('../js/logic.js');
  assert.equal(chargeSeq({ noticeNo: 1, cycleNo: 1 }), 1);
  assert.equal(chargeSeq({ noticeNo: 2, cycleNo: 3 }), 3);
  assert.equal(chargeSeq({ noticeNo: 3, cycleNo: 3 }), 3);
  assert.equal(chargeSeq({ noticeNo: 4, cycleNo: 3 }), 4);
  assert.equal(chargeSeq({ noticeNo: 0, cycleNo: 0 }), 1);
  assert.equal(chargeSeq({ noticeNo: null, cycleNo: undefined }), 1);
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

test('보완: validateStudent 기본값·실제 날짜, firstCharge 숫자 아님, 휴강일에 넣은 보강', async () => {
  const { validateStudent, firstCharge, lessonSchedule } = await import('../js/logic.js');
  assert.ok(validateStudent().errors.name);
  assert.ok(validateStudent({ name: '학생A', joined_on: '2026-13-45' }).errors.joined_on);
  assert.ok(validateStudent({ name: '학생A', joined_on: '2026-02-30' }).errors.joined_on);
  assert.deepEqual(validateStudent({ name: '학생A', joined_on: '2026-02-28' }).errors, {});
  assert.equal(firstCharge({ noticeNo: 2, fee: 'abc', roundReady: false }).amount, null);
  const r = lessonSchedule({ startDate: '2026-12-05', totalSteps: 3, offs: ['2026-12-12'], extras: ['2026-12-12'] });
  assert.deepEqual(r.lessons.map(l => [l.date, !!l.extra]), [['2026-12-05', false], ['2026-12-12', true], ['2026-12-19', false]]);
  assert.deepEqual(r.breaks, []);
});

test('rangeOffPlan: 기간 휴강 날짜 고르기', async () => {
  const { rangeOffPlan } = await import('../js/logic.js');
  // 모든 반: 기간 안 모든 날, 이미 모든 반 휴강인 날은 건너뜀
  const all = rangeOffPlan({ from: '2026-12-25', to: '2027-01-01', existing: ['2026-12-27'] });
  assert.deepEqual(all.dates, ['2026-12-25', '2026-12-26', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
  assert.equal(all.skipped, 1);
  // 한 반: 시작일과 같은 요일만, 시작일 전은 뺌, 이미 줄이 있는 날은 건너뜀
  const one = rangeOffPlan({ from: '2026-12-01', to: '2027-01-02', classStart: '2026-12-12', existing: ['2026-12-19'] });
  assert.deepEqual(one.dates, ['2026-12-12', '2026-12-26', '2027-01-02']);
  assert.equal(one.skipped, 1);
  // 잘못된 입력
  assert.ok(rangeOffPlan({ from: '', to: '2026-12-31' }).error);
  assert.ok(rangeOffPlan({ from: '2026-12-31', to: '2026-12-25' }).error);
  assert.ok(rangeOffPlan({ from: '2026-02-30', to: '2026-03-02' }).error);
  assert.ok(rangeOffPlan({ from: '2026-01-01', to: '2026-03-05' }).error); // 62일 넘음
  assert.equal(rangeOffPlan({ from: '2026-12-26', to: '2026-12-26' }).dates.length, 1);
});
