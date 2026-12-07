import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { escapeHtml, seatsBadge, stepStateText, validateConsult, lessonSchedule, todayKST, addDays, weekdayKo, mdKo } from './logic.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const ACCESS_KEY = 'beomeo_davinci_parent_access';
const PHONE_LINK = 'tel:+821086910594';
const KAKAO_LINK = 'http://pf.kakao.com/_xfxhhZX/chat';
const CONSENT_VERSION = '2026-11-29';
const CONSENT_TEXT = '수업 중 촬영한 사진과 수업 안내를 이 반 학부모에게만 공개하는 것에 동의합니다. 사진과 안내를 외부로 퍼뜨리지 않겠습니다.';

// 관리자 화면 안의 미리보기: 신청·동의 같은 실제 기록을 남기지 않는다
const PREVIEW = new URLSearchParams(location.search).has('preview') && window.parent !== window;

let classes = [];
let lastFocus = null;
let pending = null;
let schedule = null;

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
    offs: (s.days || []).filter(d => d.kind === 'off').map(d => d.date),
    extras: (s.days || []).filter(d => d.kind === 'extra').map(d => d.date),
    ons: (s.days || []).filter(d => d.kind === 'on').map(d => d.date)
  });
}

function scheduleNoteHtml(item, sched) {
  const today = todayKST();
  const next = sched.lessons.find(l => l.date >= today);
  const offs = sched.breaks.filter(b => b.date >= today && b.date <= addDays(today, 28));
  return `<p class="sched-note">${next ? `다음 수업 <strong>${mdKo(next.date)}(${weekdayKo(next.date)}) ${next.step}차시</strong>` : '모든 차시가 끝났습니다.'}${offs.map(b => `<br>${mdKo(b.date)}(${weekdayKo(b.date)}) ${escapeHtml(b.reason)}`).join('')}</p>`;
}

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

function renderCourses() {
  const list = document.getElementById('courseList');
  if (!classes.length) {
    list.innerHTML = '<div class="card"><p class="section-desc" style="margin:0">지금 공개된 반이 없습니다. 전화로 문의해 주세요.</p></div>';
    return;
  }
  list.innerHTML = classes.map(item => {
    const seat = seatsBadge(item.capacity, item.enrolled);
    const sched = lessonsOf(item);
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
        <div class="dots-grid" role="group" aria-label="${escapeHtml(item.title)} 차시별 안내 버튼">${renderDots(item, sched)}</div>
        <div class="step-chip">현재 진행: ${item.current_step > 0 ? `${item.current_step}차시` : '개강 전'}</div>
        ${sched ? scheduleNoteHtml(item, sched) : ''}
        <div style="margin-top:12px"><button class="btn-ghost" type="button" data-album="${item.id}">📷 수업 앨범</button></div>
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

async function fetchGuide(classId, code, name, phone4 = '') {
  const { data, error } = await sb.functions.invoke('lesson-guide', {
    body: { class_id: classId, code, consent: { student_name: name, agreed: true, version: CONSENT_VERSION }, phone4 }
  });
  if (error) throw error;
  return data; // {status, notes?, photos?, fee?: 'unpaid'|'paid'|'nomatch'|'locked'|null}
}

// 저장해 둔 어머니 전화 뒤 4자리: 명단과 안 맞으면 지운다(틀린 번호로 계속 묻지 않게)
function savePhone4(classId, phone4) {
  const access = readAccess();
  if (!access[classId]) return;
  if (phone4) access[classId].phone4 = phone4; else delete access[classId].phone4;
  writeAccess(access);
}

async function requestGuide(classId, step) {
  const saved = PREVIEW ? null : savedAccess(classId);
  if (saved) {
    try {
      const res = await fetchGuide(classId, saved.code, saved.name, saved.phone4 || '');
      if (res.status === 'ok') { if (res.fee === 'nomatch') savePhone4(classId, ''); showGuide(classId, step, res); return; }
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
    <p id="modalSub" class="modal-sub">${escapeHtml(item.title)} · ${step === ALBUM ? '수업 앨범과 차시 안내는' : `${step}차시 안내와 수업 사진은`} 해당 반 학부모만 볼 수 있습니다. 학원에서 받은 4자리 숫자 코드와 학생 이름을 입력하고 아래 내용에 동의해 주세요. 이 휴대폰에서는 처음 한 번만 입력합니다.</p>
    <div class="field">
      <label for="parentCodeInput">4자리 열람 코드</label>
      <input id="parentCodeInput" inputmode="numeric" maxlength="4" placeholder="숫자 4자리" autocomplete="off" />
    </div>
    <div class="field">
      <label for="studentNameInput">학생 이름</label>
      <input id="studentNameInput" maxlength="30" placeholder="홍길동" autocomplete="off" />
    </div>
    <div class="field">
      <label for="phone4Input">어머니 전화번호 뒤 4자리 (수업료 확인용, 선택)</label>
      <input id="phone4Input" inputmode="numeric" maxlength="4" placeholder="숫자 4자리" autocomplete="off" />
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
  const p4 = document.getElementById('phone4Input');
  p4.addEventListener('input', () => { p4.value = p4.value.replace(/\D/g, '').slice(0, 4); });
  document.getElementById('parentCodeSubmit').addEventListener('click', submitParentCode);
}

async function submitParentCode() {
  if (!pending) return;
  if (document.getElementById('parentCodeSubmit')?.disabled) return;
  const target = pending;
  const input = document.getElementById('parentCodeInput');
  const error = document.getElementById('parentCodeError');
  const button = document.getElementById('parentCodeSubmit');
  const code = (input.value || '').replace(/\D/g, '');
  const name = (document.getElementById('studentNameInput').value || '').trim();
  const agreed = document.getElementById('consentCheck').checked;
  const phone4 = (document.getElementById('phone4Input').value || '').replace(/\D/g, '');
  const show = msg => { error.hidden = false; error.textContent = msg; };
  if (!/^\d{4}$/.test(code)) { show('숫자 4자리를 정확히 입력해 주세요.'); return; }
  if (!name || name.length > 30) { show('학생 이름을 입력해 주세요.'); return; }
  if (phone4 && !/^\d{4}$/.test(phone4)) { show('전화번호 뒤 4자리는 숫자 4개로 입력하시거나 비워 두세요.'); return; }
  if (!agreed) { show('사진·안내 공개에 동의해 주셔야 볼 수 있습니다.'); return; }
  if (PREVIEW) { show('미리보기에서는 여기까지만 볼 수 있습니다.'); return; }
  button.disabled = true;
  try {
    const res = await fetchGuide(target.classId, code, name, phone4);
    if (res.status === 'locked') { show('틀린 입력이 많아 잠시 잠겼습니다. 1시간 뒤에 다시 시도하시거나 학원으로 문의해 주세요.'); return; }
    if (res.status === 'consent_required') { show('동의 문구가 바뀌었습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.'); return; }
    if (res.status !== 'ok') { show('열람 코드가 올바르지 않습니다.'); return; }
    const access = readAccess();
    access[target.classId] = { code, name, version: CONSENT_VERSION, ...(phone4 && res.fee !== 'nomatch' ? { phone4 } : {}) };
    writeAccess(access);
    pending = null;
    showGuide(target.classId, target.step, res);
  } catch (e) {
    console.error(e);
    show('잠시 후 다시 시도해 주세요.');
  } finally {
    if (document.getElementById('parentCodeSubmit')) button.disabled = false;
  }
}

// 차시 동그라미 대신 [수업 앨범]을 눌렀을 때의 표시
const ALBUM = 'album';
function showGuide(classId, step, guide) {
  if (step === ALBUM) openAlbum(classId, guide); else openDotInfo(classId, step, guide);
}

// 사진이 있는 수업 날짜만, 최근 수업부터
function openAlbum(classId, guide) {
  const item = classes.find(c => c.id === classId);
  const lessons = lessonsOf(item)?.lessons || [];
  const steps = Object.keys(guide.photos || {}).map(Number)
    .filter(n => Number.isInteger(n) && n >= 1 && guide.photos[String(n)]?.length)
    .sort((a, b) => b - a);
  const total = steps.reduce((n, st) => n + guide.photos[String(st)].length, 0);
  const days = steps.map(st => {
    const urls = guide.photos[String(st)];
    const l = lessons.find(x => x.step === st);
    const when = l ? `${mdKo(l.date)}(${weekdayKo(l.date)}) · ${st}차시` : `${st}차시`;
    return `
    <div class="modal-box"><h3>${escapeHtml(when)} · ${urls.length}장</h3>
      <div class="photo-grid">${urls.map((u, i) => `<a href="${escapeHtml(u)}" target="_blank" rel="noopener"><img src="${escapeHtml(u)}" alt="${escapeHtml(when)} 수업 사진 ${i + 1}" loading="lazy" /></a>`).join('')}</div>
    </div>`;
  }).join('');
  openModal(`
    <h2 id="modalTitle" class="modal-title">📷 ${escapeHtml(item.title)} 수업 앨범</h2>
    <p id="modalSub" class="modal-sub">${total ? `수업 날짜별 사진 ${total}장 · 사진을 누르면 크게 보입니다.` : '아직 올라온 수업 사진이 없습니다.'}</p>
    ${days}
    <div class="modal-actions"><button class="btn-ghost" type="button" data-close>닫기</button></div>`, '[data-close]');
}

function openDotInfo(classId, step, guide) {
  const item = classes.find(c => c.id === classId);
  const cur = item.current_step;
  const stateText = cur === 0 ? '아직 개강 전입니다.'
    : cur === step ? '현재 이 차시를 진행 중입니다.'
    : cur > step ? '이미 진행을 마친 차시입니다.'
    : '아직 진행 전 차시입니다.';
  const l = lessonsOf(item)?.lessons.find(x => x.step === step);
  const note = String(guide.notes?.[String(step)] ?? '').trim();
  const lessonText = note
    || (cur >= step && cur > 0 ? '아직 이 차시 수업 안내가 등록되지 않았습니다.' : '아직 진행 전 차시라 수업 안내가 등록되지 않았습니다.');
  const photos = guide.photos?.[String(step)] || [];
  const photoHtml = photos.length ? `
    <div class="modal-box"><h3>수업 사진 ${photos.length}장</h3>
      <div class="photo-grid">${photos.map((u, i) => `<a href="${escapeHtml(u)}" target="_blank" rel="noopener"><img src="${escapeHtml(u)}" alt="${step}차시 수업 사진 ${i + 1}" loading="lazy" /></a>`).join('')}</div>
      <p class="hint">사진을 누르면 크게 볼 수 있습니다. 사진 주소는 1시간 뒤 만료됩니다.</p>
    </div>` : '';
  const fee = guide.fee;
  const feeTop = fee === 'unpaid' ? `
    <div class="modal-box" style="background:var(--danger-soft);border-color:var(--danger)">
      <h3 style="color:var(--danger);font-size:19px">수업료 미납 중</h3>
      <p style="color:var(--danger);font-weight:700">아직 입금이 확인되지 않은 수업료가 있습니다. 이미 입금하셨다면 학원으로 알려 주세요.</p>
    </div>`
    : fee === 'paid' ? '<p class="hint" style="margin-top:10px;font-weight:700">수업료: 미납 없음</p>' : '';
  // fee 가 없으면(옛 서버) 아무것도 안 보임. 번호를 아직 안 넣었거나 안 맞으면 아래에 확인 칸.
  const feeAsk = fee === 'locked' ? '<p class="hint">수업료 확인은 잠시 후 다시 해 주세요.</p>'
    : (fee === null || fee === 'nomatch') ? `
    <div class="modal-box"><h3>수업료 납부 확인</h3>
      <p>${fee === 'nomatch' ? '학생 이름이나 번호가 학원 명단과 다릅니다. 학원에 알려 주신 어머니 전화번호 뒤 4자리를 입력해 주세요.' : '어머니 전화번호 뒤 4자리를 입력하시면 수업료 미납 여부를 함께 보여 드립니다.'}</p>
      <div class="field"><label for="feePhone4">어머니 전화번호 뒤 4자리</label><input id="feePhone4" inputmode="numeric" maxlength="4" placeholder="숫자 4자리" autocomplete="off" /></div>
      <div id="feePhone4Error" class="error" hidden></div>
      <div class="modal-actions" style="margin-top:10px"><button class="btn-ghost" type="button" id="feePhone4Submit">수업료 확인</button></div>
    </div>` : '';
  openModal(`
    <h2 id="modalTitle" class="modal-title">${escapeHtml(item.title)}</h2>
    <p id="modalSub" class="modal-sub">${step}차시 안내${l ? ` · ${mdKo(l.date)}(${weekdayKo(l.date)})${step > cur ? ' 예정' : ''}` : ''}</p>
    ${feeTop}
    <div class="modal-box"><h3>${step}차시 진행 상태</h3><p>${stateText}</p></div>
    <div class="modal-box"><h3>수업 안내</h3><p>${escapeHtml(lessonText)}</p></div>
    ${photoHtml}
    ${feeAsk}
    <div class="modal-actions">
      <button class="btn" type="button" data-inquiry>상담 신청</button>
      <button class="btn-ghost" type="button" data-close>닫기</button>
    </div>`, '.btn');
  const feeBtn = document.getElementById('feePhone4Submit');
  if (feeBtn) {
    const p4 = document.getElementById('feePhone4');
    p4.addEventListener('input', () => { p4.value = p4.value.replace(/\D/g, '').slice(0, 4); });
    feeBtn.addEventListener('click', () => checkFee(classId, step));
  }
}

async function checkFee(classId, step) {
  const btn = document.getElementById('feePhone4Submit');
  const err = document.getElementById('feePhone4Error');
  const phone4 = (document.getElementById('feePhone4').value || '').replace(/\D/g, '');
  const show = msg => { err.hidden = false; err.textContent = msg; };
  if (!/^\d{4}$/.test(phone4)) { show('숫자 4자리를 입력해 주세요.'); return; }
  const saved = savedAccess(classId);
  if (!saved) { show('처음부터 다시 열어 주세요.'); return; }
  btn.disabled = true;
  try {
    const res = await fetchGuide(classId, saved.code, saved.name, phone4);
    if (res.status !== 'ok') { show('잠시 후 다시 시도해 주세요.'); return; }
    if (res.fee === 'unpaid' || res.fee === 'paid') savePhone4(classId, phone4);
    openDotInfo(classId, step, res);
  } catch (e) {
    console.error(e);
    show('잠시 후 다시 시도해 주세요.');
  } finally {
    if (document.getElementById('feePhone4Submit')) btn.disabled = false;
  }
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
  if (PREVIEW) { result.hidden = false; result.textContent = '미리보기에서는 신청이 접수되지 않습니다.'; return; }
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
  const album = e.target.closest('[data-album]');
  if (album) { requestGuide(Number(album.dataset.album), ALBUM); return; }
  if (e.target.closest('[data-close]')) { closeModal(); return; }
  if (e.target.closest('[data-inquiry]')) { openInquiry(); }
});

window.openInquiry = openInquiry;
window.closeModal = closeModal;

// 이 기기에서 관리자로 로그인해 둔 경우에만 돌아가는 버튼을 보인다 (실제 권한은 관리자 화면에서 확인)
function showAdminLink() {
  try { if (!localStorage.getItem(`sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`)) return; } catch { return; }
  const a = document.createElement('a');
  a.href = '/admin';
  a.className = 'admin-link';
  a.textContent = '관리자 화면으로';
  document.body.appendChild(a);
}

if (PREVIEW) {
  loadSchedule();
  const fallback = setTimeout(loadClasses, 3000);
  window.addEventListener('message', e => {
    if (e.origin !== location.origin || e.source !== window.parent || e.data?.type !== 'preview-classes') return;
    clearTimeout(fallback);
    if (Array.isArray(e.data.classes)) { classes = e.data.classes; renderCourses(); } else loadClasses();
  });
  window.parent.postMessage('preview-ready', location.origin);
} else {
  loadClasses();
  loadSchedule();
  showAdminLink();
}
