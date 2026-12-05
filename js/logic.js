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
