import { sb, state, toast, fail, saveCourseGuide } from './admin-common.js';
import { escapeHtml, resizeTotal, randomParentCode, MAX_STEPS, formatPhone, isBlankNote, dueLesson, todayKST, mdKo, weekdayKo, addDays } from './logic.js';
import { loadSchedule, scheduleFor } from './admin-schedule.js';
import { renderLibraryTab } from './admin-library.js';
import { openPreview } from './admin-preview.js';
import { renderComposeTab, resetComposeOnEnter } from './admin-compose.js';
import { renderCalendarTab } from './admin-calendar.js';
import { renderRosterTab } from './admin-roster.js';
import { renderAlbumTab } from './admin-album.js';

const app = document.getElementById('app');
let newConsultCount = 0;
const NEW_COURSE = '__new';
const TABS = [['classes', '반 관리'], ['calendar', '달력'], ['roster', '원생 명단'], ['compose', '공지 만들기'], ['album', '사진 앨범'], ['library', '공지 저장소'], ['consults', '상담 신청']];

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
let shownTab = null;
export function renderShell() {
  // 다른 탭에서 [공지 만들기]로 들어올 때만 번호·차시·날짜·고치던 글을 새로 잡는다 (반은 그대로)
  if (state.tab === 'compose' && shownTab !== 'compose') resetComposeOnEnter();
  shownTab = state.tab;
  app.innerHTML = `
    <header class="top">
      <div class="wrap">
        <div class="top-row">
          <h1>범어다빈치스쿨 관리자</h1>
          <div class="top-actions">
            <button class="btn-ghost" type="button" id="previewBtn">홈페이지 미리보기</button>
            <button class="btn-ghost" type="button" id="logoutBtn">로그아웃</button>
          </div>
        </div>
        <nav class="tabs">${TABS.map(([key, label]) => `
          <button class="tab ${state.tab === key ? 'active' : ''}" type="button" data-tab="${key}">${label}${key === 'consults' && newConsultCount ? `<span class="count">${newConsultCount}</span>` : ''}</button>`).join('')}
        </nav>
      </div>
    </header>
    <main class="wrap" id="panel"></main>`;
  document.getElementById('previewBtn').addEventListener('click', openPreview);
  document.getElementById('logoutBtn').addEventListener('click', async () => { await sb.auth.signOut(); renderLogin(); });
  app.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { state.tab = b.dataset.tab; renderShell(); }));
  const panel = document.getElementById('panel');
  const render = { classes: renderClassesTab, calendar: renderCalendarTab, roster: renderRosterTab, compose: renderComposeTab, album: renderAlbumTab, library: renderLibraryTab, consults: renderConsultTab }[state.tab];
  render(panel);
}

// ---------- 반 관리 ----------
async function renderClassesTab(panel) {
  panel.innerHTML = '<p class="empty">불러오는 중…</p>';
  const [cls, crs, con, gd, sd] = await Promise.all([
    sb.from('classes').select('*').order('sort_order').order('id'),
    sb.from('courses').select('*').order('name'),
    sb.from('photo_consents').select('*').order('created_at'),
    sb.from('course_guides').select('*'),
    loadSchedule().then(v => ({ data: v, error: null }), error => ({ data: null, error }))
  ]);
  if (cls.error || crs.error || con.error || gd.error) {
    fail(cls.error || crs.error || con.error || gd.error, '반 목록을 불러오지 못했어요.');
    panel.innerHTML = '<p class="empty">반 목록을 불러오지 못했어요. 새로고침해 주세요.</p>';
    return;
  }
  state.classes = cls.data;
  state.courses = crs.data;
  state.consents = con.data;
  state.guides = gd.data;
  if (sd.error) console.error(sd.error); // 날짜 정보를 못 불러와도 반 관리는 보여 준다
  state.schedule = sd.error ? null : sd.data;
  panel.innerHTML = `
    <div class="toolbar"><h2>반 ${state.classes.length}개</h2><button class="btn" type="button" data-act="add">새 반 추가</button></div>
    ${dueBarHtml()}
    <div class="list">${state.classes.map(classCardHtml).join('') || '<p class="empty">아직 반이 없어요. 새 반을 추가해 주세요.</p>'}</div>`;
  panel.addEventListener('click', onClassClick);
  panel.addEventListener('submit', onClassSubmit);
  panel.addEventListener('change', onCourseChange);
  panel.addEventListener('keydown', e => {
    if (e.target.name !== 'new_course' || e.key !== 'Enter') return;
    e.preventDefault(); // 반 정보 전체가 저장되지 않게
    if (!e.isComposing) e.target.closest('[data-new-course]').querySelector('[data-act=course-add]').click();
  });
}

// [반 정보 고치기]로 열어 둔 반 (다시 그려도 열린 채로 둔다)
const openEdit = new Set();

function field(id, key, label, value, attrs = '') {
  return `<div class="field"><label for="${key}-${id}">${label}</label><input id="${key}-${id}" name="${key}" value="${escapeHtml(value ?? '')}" ${attrs} /></div>`;
}

function classCardHtml(c) {
  let steps = `<button class="step-btn ${c.current_step === 0 ? 'active' : ''}" type="button" data-act="step" data-step="0">개강 전</button>`;
  for (let i = 1; i <= c.total_steps; i++) {
    steps += `<button class="step-btn ${c.current_step === i ? 'active' : ''}" type="button" data-act="step" data-step="${i}">${i}</button>`;
  }
  const courseOptions = `<option value="">(과정 없음)</option>` + state.courses.map(co =>
    `<option value="${co.id}" ${co.id === c.course_id ? 'selected' : ''}>${escapeHtml(co.name)}</option>`).join('') + `<option value="${NEW_COURSE}">+ 새 과정 추가</option>`;
  return `
  <article class="card class-card" data-id="${c.id}">
    <div class="card-head">
      <div>
        <h3>${escapeHtml(c.title || '제목 없음')}</h3>
        <p class="meta">${escapeHtml(c.day)} ${escapeHtml(c.time)} · ${c.is_visible ? '홈페이지에 보임' : '숨김'}</p>
      </div>
      <button class="btn-ghost" type="button" data-act="edit-toggle" aria-expanded="${openEdit.has(c.id)}">${openEdit.has(c.id) ? '고치기 닫기' : '반 정보 고치기'}</button>
    </div>

    <form class="box" data-form ${openEdit.has(c.id) ? '' : 'hidden'}>
      <h4>반 정보 고치기</h4>
      <p class="hint">요일·시간·제목·정원 등을 고친 뒤 맨 아래 [반 정보 저장]을 눌러 주세요.</p>
      <div class="grid3">
        ${field(c.id, 'day', '요일', c.day)}
        ${field(c.id, 'time', '시간', c.time)}
        ${field(c.id, 'type', '구분', c.type)}
      </div>
      ${field(c.id, 'title', '책·반 제목', c.title)}
      ${field(c.id, 'subtitle', '반 소개 한 줄', c.subtitle)}
      <div class="field"><label for="curriculum-${c.id}">커리큘럼 (한 줄에 하나)</label><textarea id="curriculum-${c.id}" name="curriculum">${escapeHtml((c.curriculum || []).join('\n'))}</textarea></div>
      <div class="grid2">
        <div class="field"><label for="course-${c.id}">공지 저장소 과정</label><select id="course-${c.id}" name="course_id" data-prev="${c.course_id ?? ''}">${courseOptions}</select>
          <div data-new-course hidden>
            <div class="field"><label for="new-course-${c.id}">새 과정 이름</label><input id="new-course-${c.id}" name="new_course" maxlength="80" placeholder="예: 도서관 수와 독서량" /></div>
            <div class="actions">
              <button class="btn-ghost" type="button" data-act="course-add">과정 추가</button>
              <button class="btn-ghost" type="button" data-act="course-cancel">취소</button>
            </div>
          </div>
        </div>
      </div>
      <div class="grid3">
        ${field(c.id, 'start_date', '시작일 (첫 수업 날짜)', c.start_date ?? '', 'type="date"')}
        ${field(c.id, 'fee_amount', '4번 수업료 (원, 비우면 미정)', c.fee_amount ?? '', 'inputmode="numeric"')}
        ${field(c.id, 'notice_no', '지금 공지 번호 (#0~#4, 0은 아직 없음)', c.notice_no ?? 0, 'inputmode="numeric" maxlength="1"')}
      </div>
      <label class="check"><input type="checkbox" name="count_from_roster" ${c.count_from_roster ? 'checked' : ''} /> 현재 인원을 [원생 명단]에서 자동으로 세기</label>
      <div class="grid3">
        ${field(c.id, 'capacity', '정원 (비우면 표시 안 함)', c.capacity ?? '', 'inputmode="numeric"')}
        ${field(c.id, 'enrolled', c.count_from_roster ? '현재 인원 (명단에서 자동)' : '현재 인원', c.enrolled, `inputmode="numeric"${c.count_from_roster ? ' readonly' : ''}`)}
        ${field(c.id, 'parent_code', '학부모 코드 (숫자 4자리)', c.parent_code, 'inputmode="numeric" maxlength="4"')}
      </div>
      <div class="grid2">
        ${field(c.id, 'sort_order', '보이는 순서 (작을수록 위)', c.sort_order, 'inputmode="numeric"')}
        <label class="check"><input type="checkbox" name="is_visible" ${c.is_visible ? 'checked' : ''} /> 홈페이지에 보이기</label>
      </div>
      <div class="error" data-form-error hidden></div>
      <div class="actions">
        <button class="btn" type="submit">반 정보 저장</button>
        <button class="btn-ghost" type="button" data-act="edit-cancel">저장하지 않고 닫기</button>
        <button class="btn-danger" type="button" data-act="delete">이 반 삭제</button>
      </div>
    </form>

    <div class="box">
      <h4>진도</h4>
      <div class="steps">${steps}</div>
      <div class="total-row">
        <button class="round" type="button" data-act="total" data-delta="-1" aria-label="전체 차시 하나 줄이기">−</button>
        <strong>전체 ${c.total_steps}차시</strong>
        <button class="round" type="button" data-act="total" data-delta="1" aria-label="전체 차시 하나 늘리기">+</button>
      </div>
      ${scheduleLineHtml(c)}
      ${noteBoxHtml(c)}
    </div>

    ${consentBoxHtml(c)}

  </article>`;
}

function scheduleLineHtml(c) {
  if (!c.start_date) return '<p class="hint">시작일을 넣으면 차시별 날짜가 보여요. (반 정보 고치기)</p>';
  if (!state.schedule) return '<p class="hint">날짜 정보를 불러오지 못했어요. 새로고침해 주세요.</p>';
  const { lessons, breaks } = scheduleFor(c, state.schedule);
  const today = todayKST();
  const next = lessons.find(l => l.date >= today);
  const soonBreaks = breaks.filter(b => b.date >= today && b.date <= addDays(today, 28));
  return `<div class="sched-line">
    ${lessons.map(l => `<span class="sched-chip ${l.step === c.current_step ? 'cur' : ''}">${l.step}차시 ${escapeHtml(l.date.slice(5).replace('-', '/'))}(${weekdayKo(l.date)})${l.extra ? ' 보강' : ''}</span>`).join('')}
  </div>
  <p class="hint">${next ? `다음 수업 ${mdKo(next.date)}(${weekdayKo(next.date)}) ${next.step}차시` : '남은 수업이 없어요'}${soonBreaks.map(b => ` · ${mdKo(b.date)} ${escapeHtml(b.reason)}`).join('')}</p>`;
}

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

// 진도를 바꾼 뒤 [수업일이 된 반] 줄을 맞춘다 (state.classes는 replaceCard가 이미 바꿨다)
function refreshDueBar() {
  const bar = document.querySelector('.due-bar');
  const html = dueBarHtml();
  if (bar) { if (html) bar.outerHTML = html; else bar.remove(); }
  else if (html) document.querySelector('#panel .toolbar')?.insertAdjacentHTML('afterend', html);
}

// 지금 진도 차시의 안내: 과정 안내(같은 과정 반 모두) 또는 이 반만의 안내
function noteBoxHtml(c) {
  const cur = c.current_step;
  const unlock = '<button class="btn-ghost" type="button" data-act="unlock">코드 잠금 풀기</button>';
  if (cur === 0) {
    return `<p class="hint">개강 전이라 학부모님께 보이는 안내가 없어요. 진도 숫자를 누르면 그 차시까지의 안내가 보여요.</p>
      <div class="field" hidden><textarea id="note-${c.id}" disabled></textarea></div>
      <div class="actions">${unlock}</div>`;
  }
  const own = c.lesson_notes?.[String(cur)] ?? '';
  const hasOwn = !isBlankNote(own);
  const course = state.courses.find(co => co.id === c.course_id);
  const guide = course ? (state.guides.find(g => g.course_id === course.id && g.step === cur)?.body ?? '') : '';
  const seen = `<p class="hint">학부모님께는 1~${cur}차시 안내까지만 보여요. 다른 차시 안내는 [공지 저장소]에서 미리 써 둘 수 있어요.</p>`;
  if (!course || hasOwn) {
    return `${seen}
      <div class="field">
        <label for="note-${c.id}">${course ? `이 반만의 ${cur}차시 안내 (이 반에서는 과정 안내 대신 이 글이 보여요)` : `${cur}차시 안내 (과정을 고르면 같은 과정 반끼리 안내를 함께 쓸 수 있어요)`}</label>
        <textarea id="note-${c.id}">${escapeHtml(hasOwn ? own : '')}</textarea>
      </div>
      <div class="actions">
        <button class="btn" type="button" data-act="note-class">안내 저장</button>
        ${course ? `<button class="btn-ghost" type="button" data-act="note-revert">과정 안내로 되돌리기</button>` : ''}
        ${unlock}
      </div>`;
  }
  const sharing = state.classes.filter(x => x.course_id === course.id).map(x => `${x.day} ${x.time}`.trim());
  return `${seen}
    <div class="field">
      <label for="note-${c.id}">「${escapeHtml(course.name)}」 ${cur}차시 안내 · 같은 과정 반 모두에 보여요 (${escapeHtml(sharing.join(', '))})</label>
      <textarea id="note-${c.id}">${escapeHtml(guide)}</textarea>
    </div>
    ${guide ? '' : '<p class="hint">아직 이 차시 과정 안내가 없어요. 써서 저장하면 같은 과정 반 모두에 보여요.</p>'}
    <div class="actions">
      <button class="btn" type="button" data-act="note-course">과정 안내 저장</button>
      <button class="btn-ghost" type="button" data-act="note-class">이 반에만 저장</button>
      ${unlock}
    </div>`;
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

function replaceCard(updated, { keepForm = true, keepNote = true } = {}) {
  const oldCard = document.querySelector(`.class-card[data-id="${updated.id}"]`);
  const oldClass = state.classes.find(c => c.id === updated.id);
  // 바꾸기 전에 입력 중인 값을 모아 둔다
  const saved = {};
  const oldForm = oldCard?.querySelector('[data-form]');
  const newCourseOpen = !!oldForm && !oldForm.querySelector('[data-new-course]').hidden;
  if (oldForm && keepForm) {
    for (const el of oldForm.elements) {
      if (!el.name) continue;
      saved[el.name] = el.type === 'checkbox' ? el.checked : el.value;
    }
  }
  const oldNoteEl = oldCard?.querySelector(`#note-${updated.id}`);
  const oldNote = oldNoteEl && !oldNoteEl.disabled ? oldNoteEl.value : null;

  state.classes = state.classes.map(c => (c.id === updated.id ? updated : c));
  if (oldCard) oldCard.outerHTML = classCardHtml(updated);

  const el = document.querySelector(`.class-card[data-id="${updated.id}"]`);
  if (!el) return;
  if (keepForm && oldForm) {
    const form = el.querySelector('[data-form]');
    for (const control of form ? form.elements : []) {
      if (!control.name || !(control.name in saved)) continue;
      if (control.type === 'checkbox') control.checked = saved[control.name];
      else control.value = saved[control.name];
    }
    if (form) {
      form.elements.course_id.dataset.prev = form.elements.course_id.value;
      form.querySelector('[data-new-course]').hidden = !newCourseOpen;
    }
  }
  const newNoteEl = el.querySelector(`#note-${updated.id}`);
  if (keepNote && oldNote !== null && newNoteEl && !newNoteEl.disabled
      && oldClass && oldClass.current_step === updated.current_step) {
    newNoteEl.value = oldNote;
  }
}

async function updateClass(id, patch, okMsg = '저장했어요', opts = {}) {
  const { data, error } = await sb.from('classes').update(patch).eq('id', id).select().single();
  if (error) { fail(error); return null; }
  replaceCard(data, opts);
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
  const feeAmount = optionalInt('fee_amount', 0, 10000000);
  const noticeStr = v('notice_no');
  const start = v('start_date');
  const enrolledStr = v('enrolled');
  const sortStr = v('sort_order');
  const code = v('parent_code');
  if (!capacity.ok) return { error: '정원은 숫자로 쓰거나 비워 주세요.' };
  if (!feeAmount.ok) return { error: '4번 수업료는 숫자로 쓰거나 비워 주세요.' };
  if (!/^[0-4]$/.test(noticeStr)) return { error: '지금 공지 번호는 0~4 중 하나로 써 주세요.' };
  if (start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) return { error: '시작일을 날짜로 골라 주세요.' };
  if (!/^\d+$/.test(enrolledStr)) return { error: '현재 인원은 숫자로 써 주세요.' };
  if (!/^-?\d+$/.test(sortStr)) return { error: '보이는 순서는 숫자로 써 주세요.' };
  if (!/^\d{4}$/.test(code)) return { error: '학부모 코드는 숫자 4자리여야 해요.' };
  if (state.classes.some(c => c.parent_code === code && c.id !== id)) {
    return { error: '다른 반과 같은 학부모 코드예요. 다른 숫자로 바꿔 주세요.' };
  }
  const courseVal = form.elements.course_id.value;
  const fromRoster = form.elements.count_from_roster.checked;
  const patch = {
      day: v('day'), time: v('time'), type: v('type'), title: v('title'), subtitle: v('subtitle'),
      curriculum: form.elements.curriculum.value.split('\n').map(s => s.trim()).filter(Boolean),
      course_id: courseVal === '' ? null : Number(courseVal),
      fee_amount: feeAmount.value, notice_no: Number(noticeStr), start_date: start || null, count_from_roster: fromRoster,
      capacity: capacity.value, enrolled: Number(enrolledStr),
      parent_code: code, sort_order: Number(sortStr), is_visible: form.elements.is_visible.checked
  };
  if (fromRoster) delete patch.enrolled; // 트리거가 명단에서 센다
  return { patch };
}

// "+ 새 과정 추가"를 고르면 원래 고른 과정으로 되돌리고 이름 칸을 연다
function onCourseChange(e) {
  const sel = e.target;
  if (sel.name !== 'course_id') return;
  if (sel.value !== NEW_COURSE) { sel.dataset.prev = sel.value; return; }
  sel.value = sel.dataset.prev;
  const box = sel.form.querySelector('[data-new-course]');
  box.hidden = false;
  box.querySelector('input').focus();
}

async function addCourse(form) {
  const input = form.elements.new_course;
  const name = input.value.trim();
  if (!name) { toast('새 과정 이름을 써 주세요'); input.focus(); return; }
  let course = state.courses.find(co => co.name === name);
  const existed = !!course;
  if (!existed) {
    const { data, error } = await sb.from('courses').insert({ name }).select().single();
    if (error) { fail(error, '과정을 추가하지 못했어요.'); return; }
    course = data;
    state.courses.push(course);
    document.querySelectorAll('.class-card select[name=course_id]').forEach(sel => {
      sel.insertBefore(new Option(course.name, course.id), sel.querySelector(`option[value="${NEW_COURSE}"]`));
    });
  }
  // 저장을 기다리는 동안 카드가 다시 그려졌을 수 있어 지금 화면의 폼을 다시 찾는다
  const now = document.getElementById(form.elements.course_id.id)?.form;
  if (now) {
    now.elements.course_id.value = String(course.id);
    now.elements.course_id.dataset.prev = String(course.id);
    now.elements.new_course.value = '';
    now.querySelector('[data-new-course]').hidden = true;
  }
  toast(`${existed ? '이미 있는 과정이라 그 과정을 골랐어요.' : '과정을 추가하고 골랐어요.'} [반 정보 저장]을 눌러 주세요.`);
}

async function addClass() {
  const used = new Set(state.classes.map(c => c.parent_code));
  const minOrder = state.classes.length ? Math.min(...state.classes.map(c => c.sort_order)) : 1;
  const { data: created, error } = await sb.from('classes').insert({
    day: '요일', time: '시간', type: '탐구반', title: '새 반 제목', subtitle: '반 소개를 입력해 주세요.',
    curriculum: [], total_steps: 9, current_step: 0, capacity: null, enrolled: 0,
    is_visible: false, sort_order: minOrder - 1, parent_code: randomParentCode(used)
  }).select('id').single();
  if (error) { fail(error, '반을 추가하지 못했어요.'); return; }
  openEdit.add(created.id);
  toast('새 반을 맨 위에 숨김 상태로 추가했어요. 내용을 채우고 "홈페이지에 보이기"를 켜 주세요.');
  renderShell();
}

async function deleteClass(c) {
  if (!confirm(`"${c.title}" 반을 삭제할까요? 차시 안내·보낸 공지·수업 사진도 함께 지워지고 되돌릴 수 없어요.\n이 반 학생들은 '반 없음'이 돼요.
잠시 내리기만 하려면 "홈페이지에 보이기"를 끄세요.`)) return;
  const { data: fr, error: e0 } = await sb.from('fee_rounds').select('id').eq('class_id', c.id).limit(1);
  if (e0) { fail(e0, '삭제하지 못했어요.'); return; }
  if (fr.length) { toast('수업료 기록이 있는 반은 지울 수 없어요. 숨기기(홈페이지에 보이기 끄기)를 써 주세요.'); return; }
  const { data: photos, error: e1 } = await sb.from('lesson_photos').select('path').eq('class_id', c.id);
  if (e1) { fail(e1, '삭제하지 못했어요.'); return; }
  if (photos.length) {
    const { data: removed, error: e2 } = await sb.storage.from('lesson-photos').remove(photos.map(p => p.path));
    if (e2 || (removed?.length ?? 0) !== photos.length) { fail(e2 || new Error('removed ' + (removed?.length ?? 0) + '/' + photos.length), '사진을 모두 지우지 못해 삭제를 멈췄어요.'); return; }
  }
  const { error } = await sb.from('classes').delete().eq('id', c.id);
  if (error) {
    if (error.code === '23503') toast('수업료 기록이 있는 반은 지울 수 없어요. 숨기기(홈페이지에 보이기 끄기)를 써 주세요.');
    else fail(error, '삭제하지 못했어요.');
    return;
  }
  toast('삭제했어요');
  renderShell();
}

async function onClassClick(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'due-step' || act === 'due-off') {
    const id = Number(btn.closest('[data-id]').dataset.id);
    btn.disabled = true;
    const res = act === 'due-step'
      ? await sb.from('classes').update({ current_step: Number(btn.dataset.step) }).eq('id', id)
      : await sb.from('class_days').delete().eq('class_id', id).eq('date', btn.dataset.date)
        .then(r => (r.error ? r : sb.from('class_days').insert({ class_id: id, date: btn.dataset.date, kind: 'off' })));
    if (res.error) { btn.disabled = false; fail(res.error); return; }
    toast(act === 'due-step' ? '진도를 넘겼어요. 그 차시 안내가 학부모님께 보여요.' : '휴강으로 바꿨어요. 뒤 차시 날짜가 한 주씩 밀려요.');
    renderShell();
    return;
  }
  if (act === 'add') {
    btn.disabled = true;
    try { await addClass(); } finally { btn.disabled = false; }
    return;
  }
  const card = btn.closest('.class-card');
  if (!card) return;
  const c = state.classes.find(x => String(x.id) === card.dataset.id);
  if (!c) return;
  if (act === 'edit-toggle') {
    const form = card.querySelector('[data-form]');
    if (form.hidden) {
      openEdit.add(c.id);
      form.hidden = false;
      btn.textContent = '고치기 닫기';
      btn.setAttribute('aria-expanded', 'true');
      form.elements.day.focus();
    } else {
      openEdit.delete(c.id);
      form.hidden = true;
      btn.textContent = '반 정보 고치기';
      btn.setAttribute('aria-expanded', 'false');
    }
  } else if (act === 'edit-cancel') {
    openEdit.delete(c.id);
    replaceCard(c, { keepForm: false });
    document.querySelector(`.class-card[data-id="${c.id}"] [data-act=edit-toggle]`)?.focus();
  } else if (act === 'step') {
    if (await updateClass(c.id, { current_step: Number(btn.dataset.step) }, '진도를 바꿨어요')) refreshDueBar();
  } else if (act === 'total') {
    const next = resizeTotal(c.current_step, c.total_steps, Number(btn.dataset.delta));
    if (next.total === c.total_steps) { toast(`전체 차시는 1~${MAX_STEPS} 사이예요`); return; }
    if (await updateClass(c.id, { total_steps: next.total, current_step: next.current }, `전체 ${next.total}차시로 바꿨어요`)) refreshDueBar();
  } else if (act === 'note-course') {
    const text = document.getElementById(`note-${c.id}`).value;
    const guideOf = x => state.guides.find(g => g.course_id === x.course_id && g.step === x.current_step)?.body ?? '';
    // 같은 과정의 다른 반 카드: 저장 전 과정 안내 그대로면 새 안내로 바꾸고, 원장님이 고치던 글만 남긴다
    const typed = new Map(state.classes.filter(x => x.course_id === c.course_id && x.id !== c.id).map(x => {
      const el = document.getElementById(`note-${x.id}`);
      return [x.id, !!el && !el.disabled && el.value !== guideOf(x)];
    }));
    if (!(await saveCourseGuide(c.course_id, c.current_step, text))) return;
    state.classes.filter(x => x.course_id === c.course_id)
      .forEach(x => replaceCard(x, { keepNote: typed.get(x.id) === true }));
    toast(text.trim() ? '과정 안내를 저장했어요. 같은 과정 반 모두에 보여요.' : '과정 안내를 지웠어요');
  } else if (act === 'note-class' || act === 'note-revert') {
    const text = act === 'note-revert' ? '' : document.getElementById(`note-${c.id}`).value;
    if (act === 'note-revert' && !confirm('이 반만의 안내를 지우고 과정 안내를 보여 줄까요?')) return;
    const { data, error } = await sb.rpc('set_lesson_note', { p_class_id: c.id, p_step: c.current_step, p_text: text.trim() });
    if (error) { fail(error); return; }
    replaceCard({ ...c, lesson_notes: data }, { keepNote: false });
    toast(act === 'note-revert' ? '과정 안내로 되돌렸어요' : '이 반 안내를 저장했어요');
  } else if (act === 'course-add') {
    btn.disabled = true;
    try { await addCourse(btn.closest('form')); } finally { btn.disabled = false; }
  } else if (act === 'course-cancel') {
    const box = btn.closest('[data-new-course]');
    box.querySelector('input').value = '';
    box.hidden = true;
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
    replaceCard(state.classes.find(x => x.id === c.id));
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
  openEdit.delete(id);
  const saved = await updateClass(id, patch, '반 정보를 저장했어요', { keepForm: false });
  if (!saved) openEdit.add(id);
  else refreshDueBar();
}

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
          <div class="actions"><button class="btn-ghost" type="button" data-consult-roster>명단에 넣기</button><button class="btn-danger" type="button" data-consult-delete>삭제</button></div>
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
    const toRoster = e.target.closest('[data-consult-roster]');
    if (toRoster) {
      const r = data.find(x => x.id === Number(toRoster.closest('[data-consult]').dataset.consult));
      state.rosterPrefill = { name: r.student_name, school: r.school, grade: r.grade, mother_phone: r.mother_phone };
      state.tab = 'roster';
      renderShell();
      return;
    }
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

sb.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') renderLogin(); });
boot();
