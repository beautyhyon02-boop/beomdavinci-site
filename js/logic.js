export const MAX_STEPS = 60;
export const MAX_PHOTOS_PER_UPLOAD = 10;

// 내용 없는 안내: 빈칸이거나 "12월 5일 #3차시" 한 줄뿐 (데이터베이스 is_blank_note 와 같은 규칙)
export function isBlankNote(text) {
  const t = String(text ?? '').trim();
  return t === '' || /^\d{1,2}월\s*\d{1,2}일\s*#\d{1,2}차시$/.test(t);
}

// 학부모에게 보이는 안내: 반만의 안내가 있으면 그것, 없으면 과정 안내
export function effectiveNote(classNote, courseGuide) {
  return isBlankNote(classNote) ? String(courseGuide ?? '') : String(classNote);
}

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

// 홈페이지 미리보기: 저장된 반 목록에 고치던 값을 얹고, 보이는 반만 홈페이지 순서대로 (학부모 코드 등은 빼고)
export function previewClasses(classes, drafts) {
  const num = (v, saved) => (/^-?\d+$/.test(String(v).trim()) ? Number(v) : saved);
  return classes.map(c => {
    const d = drafts[c.id];
    const base = {
      id: c.id, day: c.day, time: c.time, type: c.type, title: c.title, subtitle: c.subtitle,
      curriculum: c.curriculum || [], total_steps: c.total_steps, current_step: c.current_step,
      capacity: c.capacity ?? null, enrolled: c.enrolled, sort_order: c.sort_order, is_visible: c.is_visible
    };
    if (!d) return base;
    return {
      ...base,
      day: d.day.trim(), time: d.time.trim(), type: d.type.trim(), title: d.title.trim(), subtitle: d.subtitle.trim(),
      curriculum: d.curriculum.split('\n').map(s => s.trim()).filter(Boolean),
      capacity: d.capacity.trim() === '' ? null : num(d.capacity, base.capacity),
      enrolled: num(d.enrolled, base.enrolled), sort_order: num(d.sort_order, base.sort_order), is_visible: d.is_visible
    };
  }).filter(c => c.is_visible).sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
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
const LABELS = { student_name: ['학생 이름을', '학생 이름은'], school: ['학교를', '학교는'], grade: ['학년을', '학년은'] };

export function validateConsult(input) {
  const value = {
    student_name: String(input.student_name ?? '').trim(),
    school: String(input.school ?? '').trim(),
    grade: String(input.grade ?? '').trim(),
    mother_phone: normalizePhone(input.mother_phone)
  };
  const errors = {};
  for (const key of Object.keys(LIMITS)) {
    if (!value[key]) errors[key] = `${LABELS[key][0]} 입력해 주세요.`;
    else if (value[key].length > LIMITS[key]) errors[key] = `${LABELS[key][1]} ${LIMITS[key]}자 이내로 입력해 주세요.`;
  }
  if (!/^01\d{8,9}$/.test(value.mother_phone)) errors.mother_phone = '휴대폰 번호를 정확히 입력해 주세요.';
  return { value, errors };
}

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
  const amount = fee === null || fee === undefined || fee === '' || !Number.isFinite(Number(fee)) ? null : Math.round((Number(fee) * lessons) / 4 / 10) * 10;
  return { lessons, amount, joinRound: no === 4 && !!roundReady };
}

// 손으로 만드는 수업료 칸(첫 수업료·기록 추가)의 회차: #1~#3이면 지금 회차, #4나 공지 없음이면 다음 회차
export function chargeSeq({ noticeNo, cycleNo }) {
  const no = Number(noticeNo) || 0;
  const cycle = Number(cycleNo) || 0;
  return no >= 1 && no <= 3 ? cycle : cycle + 1;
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

function isRealDate(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

const STUDENT_LIMITS = { name: 30, school: 40, grade: 20, memo: 500 };
export function validateStudent(input = {}) {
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
  if (value.joined_on && (!/^\d{4}-\d{2}-\d{2}$/.test(value.joined_on) || !isRealDate(value.joined_on))) errors.joined_on = '날짜를 골라 주세요.';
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

// 기간 휴강: from~to 안에서 휴강으로 넣을 날짜. classStart 가 있으면 그 반 요일(시작일부터)만, existing 날짜는 건너뜀
export const MAX_RANGE_DAYS = 62;
export function rangeOffPlan({ from, to, classStart = null, existing = [] }) {
  const ok = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && isRealDate(d);
  if (!ok(from) || !ok(to)) return { error: '시작 날짜와 끝 날짜를 골라 주세요.' };
  if (from > to) return { error: '끝 날짜가 시작 날짜보다 앞이에요.' };
  if (addDays(from, MAX_RANGE_DAYS - 1) < to) return { error: `한 번에 ${MAX_RANGE_DAYS}일까지만 정할 수 있어요.` };
  const have = new Set(existing);
  const wd = classStart ? new Date(`${classStart}T12:00:00Z`).getUTCDay() : null;
  const dates = [];
  let skipped = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (classStart && (d < classStart || new Date(`${d}T12:00:00Z`).getUTCDay() !== wd)) continue;
    if (have.has(d)) skipped++;
    else dates.push(d);
  }
  return { dates, skipped };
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
    const hol = holidays[cand];
    if (extra[ei] === cand) {
      ei++; // 정규 수업일과 같은 날의 보강은 따로 세지 않되, 쉬는 날에 넣은 보강은 수업으로 센다
      if (off.has(cand) || (hol && !on.has(cand))) {
        lessons.push({ step: lessons.length + 1, date: cand, extra: true });
        cand = addDays(cand, 7);
        continue;
      }
    }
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
